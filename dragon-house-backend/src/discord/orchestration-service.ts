import type { AppConfig } from '../config/env.js';
import type { FamilyEventService } from '../family-events/family-event-service.js';
import type { FamilyQuestDto, FamilyQuestService } from '../quests/quest-service.js';
import type { TowerDefenseResponseStatus } from '../tower-defense/tower-defense-models.js';
import type { TowerDefenseDto, TowerDefenseService } from '../tower-defense/tower-defense-service.js';
import type { FamilyAuthContext, FamilyMember } from '../types.js';
import { isAllowedChannel } from './channel-allowlist.js';
import { DiscordIdentityResolver } from './identity-resolver.js';
import { friendlyDiscordError } from './friendly-messages.js';
import { payloadHash, renderFamilyEventMessage, renderQuestMessage, renderTowerDefenseMessage } from './message-renderer.js';
import { DiscordOrchestrationError } from './orchestration-errors.js';
import type {
  DiscordCommandRequest,
  DiscordInteractionRequest,
  DiscordInteractionResponse,
  DiscordMessageIdentity,
  DiscordMessagePayload,
  DiscordMessageRecord,
  DiscordMessageTransport,
  DiscordOrchestrationSourceModule,
  DiscordProjectionSyncState,
} from './orchestration-models.js';
import {
  DISCORD_ACTION_OUTCOME_UNKNOWN,
  type DiscordOrchestrationRepository,
  type ResolveUnresolvedActionInput,
} from './orchestration-repository.js';
import type { DiscordActionRecord, SaveDiscordActionInput } from './orchestration-models.js';
import { createLogger, type AppLogger } from '../logging/logger.js';

/** A claimed action that has not recorded an outcome for this long is treated as outcome-unknown. */
export const UNRESOLVED_ACTION_THRESHOLD_SECONDS = 300;
const OUTCOME_RECORD_ATTEMPTS = 3;

type ParsedCustomId = {
  module: 'q' | 't' | 'e';
  action: string;
  sourceId: string;
  value?: string;
};

export type DiscordPublishState = DiscordProjectionSyncState | 'published';

export type DiscordPublishReadModel = {
  sourceModule: DiscordOrchestrationSourceModule;
  sourceId: string;
  state: DiscordPublishState;
  published: boolean;
  synced: boolean;
  messageExists: boolean;
  lastSyncedAt: string | null;
  channelLabel: string | null;
  error: { code: string; message: string } | null;
};

export class DiscordOrchestrationService {
  constructor(
    private readonly config: AppConfig,
    private readonly identityResolver: DiscordIdentityResolver,
    private readonly repository: DiscordOrchestrationRepository,
    private readonly transport: DiscordMessageTransport | null,
    private readonly questService: FamilyQuestService | null,
    private readonly towerDefenseService: TowerDefenseService | null,
    private readonly familyEventService: FamilyEventService | null,
  ) {
    this.logger = createLogger(config);
  }

  private readonly logger: AppLogger;

  async handleInteraction(request: DiscordInteractionRequest, now = new Date()): Promise<DiscordInteractionResponse> {
    const parsed = parseCustomId(request.customId);
    const idempotencyKey = request.idempotencyKey ?? request.interactionId;
    const sourceModule = sourceModuleFor(parsed.module);
    const claimed = await this.repository.claimAction({
      interactionId: request.interactionId,
      idempotencyKey,
      guildId: request.guildId,
      channelId: request.channelId ?? null,
      messageId: request.messageId ?? null,
      discordUserId: request.discordUserId,
      action: parsed.action,
      sourceModule,
      sourceId: parsed.sourceId,
      status: 'received',
      metadata: { customId: request.customId },
    });
    if (!claimed) {
      const existingAction = await this.repository.findActionByIdempotencyKey(idempotencyKey);
      if (existingAction && (await this.isOutcomeUnknown(existingAction, now))) {
        // The earlier attempt may or may not have executed. Never re-run it automatically.
        return {
          ok: false,
          ephemeral: true,
          content: '⚠️ Результат попередньої спроби цієї дії невідомий. Повторно її не виконано. Зверніться до старших драконів для перевірки.',
          action: parsed.action,
          sourceModule,
          sourceId: parsed.sourceId,
          code: DISCORD_ACTION_OUTCOME_UNKNOWN,
        };
      }
      if (existingAction?.status === 'succeeded') {
        return {
          ok: true,
          ephemeral: true,
          content: 'Цю дію вже оброблено в Hub.',
          action: parsed.action,
          sourceModule,
          sourceId: parsed.sourceId,
        };
      }
      return {
        ok: false,
        ephemeral: true,
        content: 'Ця дія вже обробляється або завершилася помилкою. Щоб повторити, скористайтеся новою взаємодією в Discord.',
        action: parsed.action,
        sourceModule,
        sourceId: parsed.sourceId,
        code: existingAction?.status === 'received' ? 'DISCORD_ACTION_IN_PROGRESS' : 'DISCORD_ACTION_ALREADY_ATTEMPTED',
      };
    }

    try {
      this.assertGuildAndChannel(request.guildId, request.channelId ?? null);
      const identity = await this.identityResolver.resolve(request.discordUserId);
      const response = await this.dispatch(parsed, identity.auth, now, request);
      // From here on the action has executed: nothing below may record it as failed.
      const projection = response.ok ? await this.requestProjectionSafely(sourceModule, parsed.sourceId, identity.auth) : null;
      await this.recordExecutedAction({
        interactionId: request.interactionId,
        idempotencyKey,
        guildId: request.guildId,
        channelId: request.channelId ?? null,
        messageId: request.messageId ?? null,
        discordUserId: request.discordUserId,
        familyMemberId: identity.auth.familyMemberId,
        action: parsed.action,
        sourceModule,
        sourceId: parsed.sourceId,
        status: 'succeeded',
        metadata: { customId: request.customId, projectionState: projection?.state ?? null },
      });
      if (projection?.state === 'sync_error') {
        return { ...response, content: `${response.content}\nHub оновлено. Discord-повідомлення потребує повторної синхронізації.` };
      }
      return response;
    } catch (error) {
      const friendly = friendlyDiscordError(error);
      await this.recordFailedAction({
        interactionId: request.interactionId,
        idempotencyKey,
        guildId: request.guildId,
        channelId: request.channelId ?? null,
        messageId: request.messageId ?? null,
        discordUserId: request.discordUserId,
        action: parsed.action,
        sourceModule,
        sourceId: parsed.sourceId,
        status: 'failed',
        errorCode: friendly.code,
        metadata: { customId: request.customId },
      });
      return { ok: false, ephemeral: true, content: friendly.content, action: parsed.action, sourceModule, sourceId: parsed.sourceId, code: friendly.code };
    }
  }

  /** Actions that claimed an idempotency key but never recorded an outcome. For operator review only. */
  async listUnresolvedActions(olderThanSeconds = UNRESOLVED_ACTION_THRESHOLD_SECONDS): Promise<DiscordActionRecord[]> {
    return this.repository.listUnresolvedActions(olderThanSeconds);
  }

  /** Manual settlement of an unresolved action. Records the operator's verdict; it never executes the action again. */
  async resolveUnresolvedAction(input: ResolveUnresolvedActionInput): Promise<DiscordActionRecord | null> {
    if (!input.note.trim() || !input.resolvedBy.trim()) throw new Error('A resolver and a note are required.');
    return this.repository.resolveUnresolvedAction(input);
  }

  private async isOutcomeUnknown(action: DiscordActionRecord, now: Date): Promise<boolean> {
    if (action.status !== 'received') return false;
    const stale = now.getTime() - Date.parse(action.updatedAt) > UNRESOLVED_ACTION_THRESHOLD_SECONDS * 1000;
    if (action.errorCode !== DISCORD_ACTION_OUTCOME_UNKNOWN && !stale) return false;
    if (action.errorCode !== DISCORD_ACTION_OUTCOME_UNKNOWN) {
      const flagged = await this.repository.markActionOutcomeUnknown(action.idempotencyKey).catch(() => false);
      if (flagged) {
        this.logger.warn('discord_action_outcome_unknown', { idempotencyKey: action.idempotencyKey, action: action.action });
      }
    }
    return true;
  }

  private async requestProjectionSafely(
    sourceModule: DiscordOrchestrationSourceModule,
    sourceId: string,
    auth: FamilyAuthContext,
  ): Promise<DiscordPublishReadModel> {
    try {
      return await this.requestProjectionUpdate(sourceModule, sourceId, auth);
    } catch (error) {
      this.logger.warn('discord_projection_update_failed_after_action', {
        sourceModule,
        errorType: error instanceof Error ? error.name : 'UnknownError',
      });
      return { ...emptyPublishState(sourceModule, sourceId, labelFor(sourceModule)), state: 'sync_error' };
    }
  }

  /** Records a success with a few retries. If it still cannot be stored the row stays 'received' and is flagged for review. */
  private async recordExecutedAction(input: SaveDiscordActionInput): Promise<void> {
    for (let attempt = 1; attempt <= OUTCOME_RECORD_ATTEMPTS; attempt += 1) {
      try {
        await this.repository.saveAction(input);
        return;
      } catch (error) {
        this.logger.warn('discord_action_outcome_record_failed', {
          idempotencyKey: input.idempotencyKey,
          attempt,
          errorType: error instanceof Error ? error.name : 'UnknownError',
        });
        if (attempt < OUTCOME_RECORD_ATTEMPTS) await new Promise((resolve) => setTimeout(resolve, 25 * attempt));
      }
    }
    this.logger.error('discord_action_outcome_unrecorded', { idempotencyKey: input.idempotencyKey, action: input.action });
    await this.repository.markActionOutcomeUnknown(input.idempotencyKey).catch(() => false);
  }

  private async recordFailedAction(input: SaveDiscordActionInput): Promise<void> {
    try {
      await this.repository.saveAction(input);
    } catch (error) {
      this.logger.error('discord_action_failure_record_failed', {
        idempotencyKey: input.idempotencyKey,
        errorType: error instanceof Error ? error.name : 'UnknownError',
      });
    }
  }

  async handleCommand(request: DiscordCommandRequest, now = new Date()): Promise<DiscordInteractionResponse> {
    try {
      this.assertGuildAndChannel(request.guildId, request.channelId ?? null);
      if (request.commandName !== 'dragon') throw new Error('DISCORD_COMMAND_NOT_SUPPORTED');
      if (request.subcommand === 'me') return await this.handleMeCommand(request.discordUserId);
      if (request.subcommand === 'status') return await this.handleStatusCommand(request.discordUserId);
      const identity = await this.identityResolver.resolve(request.discordUserId);
      if (request.subcommand === 'quest') return await this.handleQuestCommand(request, identity.auth, now);
      if (request.subcommand === 'tower') return await this.handleTowerCommand(request, identity.auth, now);
      return await this.handleEventCommand(request, identity.auth, now);
    } catch (error) {
      const friendly = friendlyDiscordError(error);
      return { ok: false, ephemeral: true, content: friendly.content, action: request.subcommand, code: friendly.code };
    }
  }

  async publishQuest(questId: string, channelId: string, auth: Parameters<FamilyQuestService['getQuest']>[1]): Promise<DiscordPublishReadModel> {
    if (!this.questService) throw new Error('Quest service is unavailable.');
    this.assertConfiguredPublish(channelId, 'квестів');
    const quest = await this.questService.getQuest(questId, auth);
    return this.syncMessage({
      sourceModule: 'family_quests',
      sourceId: questId,
      messageKind: 'announcement',
      guildId: this.config.discord.guildId!,
      channelId,
    }, renderQuestMessage(quest), 'Квести');
  }

  async publishTowerDefense(defenseId: string, channelId: string, auth: Parameters<TowerDefenseService['getDefense']>[1]): Promise<DiscordPublishReadModel> {
    if (!this.towerDefenseService) throw new Error('Tower Defense service is unavailable.');
    this.assertConfiguredPublish(channelId, 'Вишки / стаки');
    const defense = await this.towerDefenseService.getDefense(defenseId, auth);
    const payload = renderTowerDefenseMessage(defense);
    return this.syncMessage({
      sourceModule: 'tower_defense',
      sourceId: defenseId,
      messageKind: 'announcement',
      guildId: this.config.discord.guildId!,
      channelId,
    }, payload, 'Вишки / стаки');
  }
  async publishFamilyEvent(eventId: string, channelId: string, auth: Parameters<FamilyEventService['getEvent']>[1]): Promise<DiscordPublishReadModel> {
    if (!this.familyEventService) throw new Error('Family Event service is unavailable.');
    this.assertConfiguredPublish(channelId, 'подій');
    const event = await this.familyEventService.getEvent(eventId, auth);
    return this.syncMessage({
      sourceModule: 'family_events',
      sourceId: eventId,
      messageKind: 'announcement',
      guildId: this.config.discord.guildId!,
      channelId,
    }, renderFamilyEventMessage(event), 'Події');
  }

  async getPublishState(sourceModule: DiscordOrchestrationSourceModule, sourceId: string, channelId: string | null, channelLabel: string): Promise<DiscordPublishReadModel> {
    if (!this.config.discord.guildId || !channelId) return emptyPublishState(sourceModule, sourceId, channelLabel);
    const record = await this.repository.findMessage({
      sourceModule,
      sourceId,
      messageKind: 'announcement',
      guildId: this.config.discord.guildId,
      channelId,
    });
    return toPublishReadModel(sourceModule, sourceId, record, channelLabel);
  }

  async requestProjectionUpdate(sourceModule: DiscordOrchestrationSourceModule, sourceId: string, auth: FamilyAuthContext): Promise<DiscordPublishReadModel> {
    const channel = this.channelFor(sourceModule);
    const channelLabel = labelFor(sourceModule);
    if (!this.config.discord.orchestration.enabled || !this.config.discord.guildId || !channel) {
      return emptyPublishState(sourceModule, sourceId, channelLabel);
    }
    const identity = {
      sourceModule,
      sourceId,
      messageKind: 'announcement',
      guildId: this.config.discord.guildId,
      channelId: channel,
    };
    const current = await this.repository.findMessage(identity);
    if (!current?.messageId) return emptyPublishState(sourceModule, sourceId, channelLabel);

    await this.repository.updateMessageMetadata({
      ...identity,
      metadata: { syncStatus: 'pending', syncError: null, lastSyncAttemptAt: new Date().toISOString() },
    });
    try {
      if (sourceModule === 'family_quests') return await this.publishQuest(sourceId, channel, auth);
      if (sourceModule === 'tower_defense') return await this.publishTowerDefense(sourceId, channel, auth);
      return await this.publishFamilyEvent(sourceId, channel, auth);
    } catch {
      const failed = await this.repository.updateMessageMetadata({
        ...identity,
        metadata: {
          syncStatus: 'sync_error',
          syncError: { code: 'DISCORD_SYNC_FAILED', message: 'Discord-повідомлення не синхронізувалося. Натисни Повторити в Hub.' },
          lastSyncAttemptAt: new Date().toISOString(),
        },
      });
      return toPublishReadModel(sourceModule, sourceId, failed ?? current, channelLabel);
    }
  }

  private async dispatch(
    parsed: ParsedCustomId,
    auth: FamilyAuthContext,
    now: Date,
    request: DiscordInteractionRequest,
  ): Promise<DiscordInteractionResponse> {
    if (parsed.module === 'q') return this.handleQuest(parsed, auth, now);
    if (parsed.module === 't') return this.handleTower(parsed, auth, now, request);
    return this.handleEvent(parsed, auth, now);
  }

  private async handleQuest(parsed: ParsedCustomId, auth: FamilyAuthContext, now: Date): Promise<DiscordInteractionResponse> {
    if (!this.questService) throw new Error('Quest service is unavailable.');
    if (parsed.action === 'join' || parsed.action === 'help') {
      const person = await this.questService.joinQuest(parsed.sourceId, {
        role: parsed.action === 'help' ? 'helper' : 'participant',
        metadata: { source: 'discord' },
      }, auth, now);
      return success('q', parsed, person.role === 'helper' ? 'Ви допомагаєте з квестом.' : 'Ви приєдналися до квесту.');
    }
    if (parsed.action === 'withdraw') {
      await this.questService.withdrawQuest(parsed.sourceId, auth, now);
      return success('q', parsed, 'Ви вийшли з квесту.');
    }
    if (parsed.action === 'complete') {
      await this.questService.completeQuest(parsed.sourceId, { comment: 'Завершено через Discord-дію Dragon House.' }, auth, now);
      return success('q', parsed, 'Квест позначено виконаним у Hub.');
    }
    const quest = await this.questService.getQuest(parsed.sourceId, auth);
    return success('q', parsed, questDetails(quest));
  }

  private async handleTower(parsed: ParsedCustomId, auth: FamilyAuthContext, now: Date, request: DiscordInteractionRequest): Promise<DiscordInteractionResponse> {
    if (!this.towerDefenseService) throw new Error('Tower Defense service is unavailable.');
    if (parsed.action === 'respond') {
      const response = assertTowerResponse(parsed.value);
      await this.towerDefenseService.respond(parsed.sourceId, {
        response,
        source: 'discord',
        externalSource: 'discord',
        externalId: request.interactionId,
        idempotencyKey: request.idempotencyKey ?? request.interactionId,
      }, auth, now);
      return success('t', parsed, towerResponseMessage(response));
    }
    if (parsed.action === 'withdraw') {
      await this.towerDefenseService.withdrawResponse(parsed.sourceId, auth, now);
      return success('t', parsed, 'Відповідь на оборону вишки відкликано.');
    }
    if (parsed.action === 'start') {
      await this.towerDefenseService.startDefense(parsed.sourceId, auth, now);
      return success('t', parsed, 'Оборону вишки розпочато в Hub.');
    }
    if (parsed.action === 'complete') {
      await this.towerDefenseService.completeDefense(parsed.sourceId, { result: parsed.value === 'lost' ? 'lost' : 'defended' }, auth, now);
      return success('t', parsed, parsed.value === 'lost' ? 'Оборону завершено як втрачену.' : 'Оборону завершено як успішну.');
    }
    if (parsed.action === 'cancel') {
      await this.towerDefenseService.cancelDefense(parsed.sourceId, { reason: 'Скасовано через Discord-дію Dragon House.' }, auth, now);
      return success('t', parsed, 'Оборону скасовано в Hub.');
    }
    const defense = await this.towerDefenseService.getDefense(parsed.sourceId, auth);
    return success('t', parsed, towerDetails(defense));
  }

  private async handleEvent(parsed: ParsedCustomId, auth: FamilyAuthContext, now: Date): Promise<DiscordInteractionResponse> {
    if (!this.familyEventService) throw new Error('Family Event service is unavailable.');
    if (parsed.action === 'respond') {
      const response = assertEventResponse(parsed.value);
      await this.familyEventService.respond(parsed.sourceId, {
        response,
        metadata: { source: 'discord' },
      }, auth, now);
      return success('e', parsed, eventResponseMessage(response));
    }
    if (parsed.action === 'withdraw') {
      await this.familyEventService.withdrawResponse(parsed.sourceId, auth, now);
      return success('e', parsed, 'Відповідь на подію відкликано.');
    }
    if (parsed.action === 'start') {
      await this.familyEventService.startEvent(parsed.sourceId, auth, now);
      return success('e', parsed, 'Подію розпочато в Hub.');
    }
    if (parsed.action === 'complete') {
      await this.familyEventService.completeEvent(parsed.sourceId, auth, now);
      return success('e', parsed, 'Подію завершено в Hub.');
    }
    if (parsed.action === 'cancel') {
      await this.familyEventService.cancelEvent(parsed.sourceId, { reason: 'Скасовано через Discord-дію Dragon House.' }, auth, now);
      return success('e', parsed, 'Подію скасовано в Hub.');
    }
    const event = await this.familyEventService.getEvent(parsed.sourceId, auth);
    return success('e', parsed, `${event.title}\nУчасники: ${event.participantCount}\nСтатус: ${event.status}`);
  }

  private async handleMeCommand(discordUserId: string): Promise<DiscordInteractionResponse> {
    const identity = await this.identityResolver.resolve(discordUserId);
    return commandSuccess('me', [
      'Dragon House Bot: працює',
      'Акаунт: привʼязано',
      'Доступ до Hub: активний',
      `Нік: ${identity.familyMember.nickname}`,
      `Роль: ${roleLabel(identity.familyMember)}`,
    ].join('\n'));
  }

  private async handleStatusCommand(discordUserId: string): Promise<DiscordInteractionResponse> {
    try {
      const identity = await this.identityResolver.resolve(discordUserId);
      return commandSuccess('status', [
        'Dragon House Bot: працює',
        'Акаунт: привʼязано',
        'Доступ до Hub: активний',
        `Нік: ${identity.familyMember.nickname}`,
        `Роль: ${roleLabel(identity.familyMember)}`,
      ].join('\n'));
    } catch (error) {
      const friendly = friendlyDiscordError(error);
      return {
        ok: false,
        ephemeral: true,
        action: 'status',
        code: friendly.code,
        content: [
          'Dragon House Hub',
          'Акаунт: не привʼязано',
          friendly.content,
        ].join('\n'),
      };
    }
  }

  private async handleQuestCommand(request: DiscordCommandRequest, auth: FamilyAuthContext, now: Date): Promise<DiscordInteractionResponse> {
    if (!this.questService) throw new Error('Quest service is unavailable.');
    const action = stringOption(request, 'action') ?? 'list';
    if (action === 'list') {
      const quests = await this.questService.listQuests({ activeOnly: true }, auth);
      return commandSuccess('quest', renderQuestList(quests.items));
    }
    const questId = requiredOption(request, 'quest_id');
    if (action === 'join') return this.withProjection(await this.handleQuest({ module: 'q', action: 'join', sourceId: questId }, auth, now), 'family_quests', questId, auth);
    if (action === 'help') return this.withProjection(await this.handleQuest({ module: 'q', action: 'help', sourceId: questId }, auth, now), 'family_quests', questId, auth);
    if (action === 'withdraw') return this.withProjection(await this.handleQuest({ module: 'q', action: 'withdraw', sourceId: questId }, auth, now), 'family_quests', questId, auth);
    if (action === 'complete') return this.withProjection(await this.handleQuest({ module: 'q', action: 'complete', sourceId: questId }, auth, now), 'family_quests', questId, auth);
    if (action === 'publish' || action === 'sync') {
      assertCanPublishFromDiscord(auth);
      const result = await this.publishQuest(questId, this.config.discord.channels.questAnnouncements ?? '', auth);
      return commandSuccess('quest', result.synced ? 'Discord-повідомлення оновлено.' : 'Квест опубліковано в Discord.');
    }
    return this.handleQuest({ module: 'q', action: 'details', sourceId: questId }, auth, now);
  }

  private async handleTowerCommand(request: DiscordCommandRequest, auth: FamilyAuthContext, now: Date): Promise<DiscordInteractionResponse> {
    if (!this.towerDefenseService) throw new Error('Tower Defense service is unavailable.');
    const action = stringOption(request, 'action') ?? 'list';
    if (action === 'list') {
      const defenses = await this.towerDefenseService.listDefenses({ status: 'all' }, auth);
      return commandSuccess('tower', renderTowerList(defenses.items));
    }
    const defenseId = requiredOption(request, 'defense_id');
    if (action === 'joining' || action === 'confirmed' || action === 'unavailable') {
      return this.withProjection(await this.handleTower({ module: 't', action: 'respond', sourceId: defenseId, value: action }, auth, now, requestFromCommand(request)), 'tower_defense', defenseId, auth);
    }
    if (action === 'withdraw') return this.withProjection(await this.handleTower({ module: 't', action: 'withdraw', sourceId: defenseId }, auth, now, requestFromCommand(request)), 'tower_defense', defenseId, auth);
    if (action === 'start') return this.withProjection(await this.handleTower({ module: 't', action: 'start', sourceId: defenseId }, auth, now, requestFromCommand(request)), 'tower_defense', defenseId, auth);
    if (action === 'complete_defended') return this.withProjection(await this.handleTower({ module: 't', action: 'complete', sourceId: defenseId, value: 'defended' }, auth, now, requestFromCommand(request)), 'tower_defense', defenseId, auth);
    if (action === 'complete_lost') return this.withProjection(await this.handleTower({ module: 't', action: 'complete', sourceId: defenseId, value: 'lost' }, auth, now, requestFromCommand(request)), 'tower_defense', defenseId, auth);
    if (action === 'cancel') return this.withProjection(await this.handleTower({ module: 't', action: 'cancel', sourceId: defenseId }, auth, now, requestFromCommand(request)), 'tower_defense', defenseId, auth);
    if (action === 'publish' || action === 'sync') {
      assertCanPublishFromDiscord(auth);
      const result = await this.publishTowerDefense(defenseId, this.config.discord.channels.towerGuard ?? '', auth);
      return commandSuccess('tower', result.synced ? 'Discord-повідомлення оновлено.' : 'Оборону вишки опубліковано в Discord.');
    }
    return this.handleTower({ module: 't', action: 'details', sourceId: defenseId }, auth, now, requestFromCommand(request));
  }

  private async handleEventCommand(request: DiscordCommandRequest, auth: FamilyAuthContext, now: Date): Promise<DiscordInteractionResponse> {
    if (!this.familyEventService) throw new Error('Family Event service is unavailable.');
    const action = stringOption(request, 'action') ?? 'list';
    if (action === 'list') {
      const events = await this.familyEventService.listEvents({ status: 'all' }, auth);
      return commandSuccess('event', renderEventList(events.items));
    }
    const eventId = requiredOption(request, 'event_id');
    if (action === 'interested' || action === 'joining' || action === 'confirmed' || action === 'declined') {
      return this.withProjection(await this.handleEvent({ module: 'e', action: 'respond', sourceId: eventId, value: action }, auth, now), 'family_events', eventId, auth);
    }
    if (action === 'withdraw') return this.withProjection(await this.handleEvent({ module: 'e', action: 'withdraw', sourceId: eventId }, auth, now), 'family_events', eventId, auth);
    if (action === 'start') return this.withProjection(await this.handleEvent({ module: 'e', action: 'start', sourceId: eventId }, auth, now), 'family_events', eventId, auth);
    if (action === 'complete') return this.withProjection(await this.handleEvent({ module: 'e', action: 'complete', sourceId: eventId }, auth, now), 'family_events', eventId, auth);
    if (action === 'cancel') return this.withProjection(await this.handleEvent({ module: 'e', action: 'cancel', sourceId: eventId }, auth, now), 'family_events', eventId, auth);
    if (action === 'publish' || action === 'sync') {
      assertCanPublishFromDiscord(auth);
      const result = await this.publishFamilyEvent(eventId, this.config.discord.channels.events ?? '', auth);
      return commandSuccess('event', result.synced ? 'Discord-повідомлення оновлено.' : 'Подію опубліковано в Discord.');
    }
    return this.handleEvent({ module: 'e', action: 'details', sourceId: eventId }, auth, now);
  }

  private async syncMessage(identity: DiscordMessageIdentity, payload: DiscordMessagePayload, channelLabel: string): Promise<DiscordPublishReadModel> {
    const hash = payloadHash(payload);
    const current = await this.repository.findMessage(identity);
    if (!this.transport) throw new DiscordOrchestrationError('DISCORD_TRANSPORT_UNAVAILABLE', 'Discord transport is unavailable.', 503);

    let sent: { messageId: string };
    let recovered = false;
    if (current?.messageId) {
      try {
        sent = await this.transport.editMessage(identity.channelId, current.messageId, payload);
      } catch {
        recovered = true;
        sent = await this.transport.sendMessage(identity.channelId, payload);
      }
    } else {
      sent = await this.transport.sendMessage(identity.channelId, payload);
    }

    const syncedAt = new Date().toISOString();
    await this.repository.saveMessage({
      ...identity,
      messageId: sent.messageId,
      payloadHash: hash,
      syncedAt,
      externalId: `${identity.sourceModule}:${identity.sourceId}:${identity.messageKind}:${identity.guildId}:${identity.channelId}`,
      metadata: {
        syncStatus: 'synced',
        syncError: null,
        ...(recovered ? { recoveredFromMissingMessage: true, previousMessageId: current?.messageId ?? null } : {}),
      },
    });
    return {
      sourceModule: identity.sourceModule,
      sourceId: identity.sourceId,
      state: current ? 'synced' : 'published',
      published: true,
      synced: Boolean(current),
      messageExists: true,
      lastSyncedAt: syncedAt,
      channelLabel,
      error: null,
    };
  }

  private assertGuildAndChannel(guildId: string, channelId: string | null): void {
    if (!this.config.discord.guildId || guildId !== this.config.discord.guildId) {
      throw new Error('DISCORD_GUILD_NOT_ALLOWED');
    }
    if (channelId && !isAllowedChannel(this.config, channelId)) {
      throw new Error('DISCORD_CHANNEL_NOT_ALLOWED');
    }
  }

  private assertConfiguredPublish(channelId: string, channelLabel: string): void {
    if (!this.config.discord.orchestration.enabled) {
      throw new DiscordOrchestrationError('DISCORD_ORCHESTRATION_DISABLED', 'Discord-оркестрація вимкнена.', 503);
    }
    if (!this.config.discord.guildId) throw new DiscordOrchestrationError('DISCORD_GUILD_NOT_CONFIGURED', 'Discord-сервер не налаштований.', 400);
    if (!channelId) throw new DiscordOrchestrationError('DISCORD_CHANNEL_NOT_CONFIGURED', `Канал Discord для ${channelLabel} не налаштований.`, 400);
    if (!isAllowedChannel(this.config, channelId)) throw new DiscordOrchestrationError('DISCORD_CHANNEL_NOT_ALLOWED', 'Discord channel is not allowed.', 403);
  }

  private channelFor(sourceModule: DiscordOrchestrationSourceModule): string | null {
    if (sourceModule === 'family_quests') return this.config.discord.channels.questAnnouncements;
    if (sourceModule === 'tower_defense') return this.config.discord.channels.towerGuard;
    return this.config.discord.channels.events;
  }

  private async withProjection(
    response: DiscordInteractionResponse,
    sourceModule: DiscordOrchestrationSourceModule,
    sourceId: string,
    auth: FamilyAuthContext,
  ): Promise<DiscordInteractionResponse> {
    if (!response.ok) return response;
    const projection = await this.requestProjectionUpdate(sourceModule, sourceId, auth);
    if (projection.state !== 'sync_error') return response;
    return { ...response, content: `${response.content}\nHub оновлено. Discord-повідомлення потребує повторної синхронізації.` };
  }
}

export function parseCustomId(customId: string): ParsedCustomId {
  const [prefix, module, action, sourceId, value] = customId.split(':');
  if (prefix !== 'dh' || !['q', 't', 'e'].includes(module) || !action || !sourceId) {
    throw new Error('Invalid Dragon House Discord custom id.');
  }
  return { module: module as ParsedCustomId['module'], action, sourceId, value };
}

function sourceModuleFor(module: ParsedCustomId['module']): DiscordOrchestrationSourceModule {
  if (module === 'q') return 'family_quests';
  if (module === 't') return 'tower_defense';
  return 'family_events';
}

function success(module: ParsedCustomId['module'], parsed: ParsedCustomId, content: string): DiscordInteractionResponse {
  return { ok: true, ephemeral: true, content, action: parsed.action, sourceModule: sourceModuleFor(module), sourceId: parsed.sourceId };
}

function commandSuccess(action: string, content: string): DiscordInteractionResponse {
  return { ok: true, ephemeral: true, content, action };
}

function assertTowerResponse(value: string | undefined): TowerDefenseResponseStatus {
  if (value === 'joining' || value === 'confirmed' || value === 'unavailable' || value === 'available') return value;
  throw new Error('Invalid tower response.');
}

function assertEventResponse(value: string | undefined) {
  if (value === 'interested' || value === 'joining' || value === 'confirmed' || value === 'declined') return value;
  throw new Error('Invalid event response.');
}

function towerResponseMessage(response: TowerDefenseResponseStatus): string {
  if (response === 'confirmed') return 'Ви підтвердили участь в обороні.';
  if (response === 'joining') return 'Ви відмітили, що йдете на оборону.';
  if (response === 'unavailable') return 'Ви відмітили, що не можете прийти.';
  return 'Відповідь на оборону оновлено.';
}

function eventResponseMessage(response: string): string {
  if (response === 'confirmed') return 'Ви підтвердили участь у події.';
  if (response === 'joining') return 'Ви відмітили, що йдете на подію.';
  if (response === 'interested') return 'Ви відмітили інтерес до події.';
  return 'Ви відмітили, що не можете прийти.';
}

function stringOption(request: DiscordCommandRequest, name: string): string | null {
  const value = request.options[name];
  return typeof value === 'string' && value.trim() ? value.trim() : null;
}

function requiredOption(request: DiscordCommandRequest, name: string): string {
  const value = stringOption(request, name);
  if (!value) throw new DiscordOrchestrationError('DISCORD_COMMAND_MISSING_OPTION', `Для цієї команди потрібно вказати ${name}.`, 400);
  return value;
}

function requestFromCommand(request: DiscordCommandRequest): DiscordInteractionRequest {
  return {
    interactionId: request.interactionId,
    idempotencyKey: request.idempotencyKey ?? request.interactionId,
    guildId: request.guildId,
    channelId: request.channelId ?? null,
    discordUserId: request.discordUserId,
    customId: `dh:command:${request.subcommand}:manual`,
  };
}

function assertCanPublishFromDiscord(auth: FamilyAuthContext): void {
  if (auth.role === 'owner' || auth.rank >= 8 || auth.permissions.includes('manage_discord_integration')) return;
  throw new DiscordOrchestrationError('DISCORD_PERMISSION_DENIED', 'Permission denied.', 403);
}

function roleLabel(member: FamilyMember): string {
  if (member.role === 'owner') return 'Голова';
  if (member.role === 'deputy') return 'Зам';
  if (member.rank >= 9) return 'Хранитель полумʼя';
  if (member.rank >= 8) return 'Старші дракони';
  return `Ранг ${member.rank}`;
}

function renderQuestList(quests: FamilyQuestDto[]): string {
  const visible = quests.slice(0, 5);
  if (!visible.length) return 'Активних або майбутніх квестів зараз немає.';
  return ['Активні квести:', ...visible.map((quest) => `• ${quest.title} — ${quest.status}`)].join('\n');
}

function renderTowerList(defenses: TowerDefenseDto[]): string {
  const visible = defenses.filter((defense) => defense.status !== 'completed' && defense.status !== 'cancelled').slice(0, 5);
  if (!visible.length) return 'Активних або майбутніх оборон зараз немає.';
  return ['Оборона вишок:', ...visible.map((defense) => `• ${defense.title} — ${defense.status}`)].join('\n');
}

function renderEventList(events: Array<{ title: string; status: string; startsAt: string }>): string {
  const visible = events.filter((event) => event.status !== 'completed' && event.status !== 'cancelled').slice(0, 5);
  if (!visible.length) return 'Майбутніх подій зараз немає.';
  return ['Сімейні події:', ...visible.map((event) => `• ${event.title} — ${formatDate(event.startsAt)} — ${event.status}`)].join('\n');
}

function questDetails(quest: FamilyQuestDto): string {
  return [
    quest.title,
    `Статус: ${quest.status}`,
    `Учасники: ${quest.participants.filter((item) => !item.leftAt).length}`,
    `Помічники: ${quest.helpers.filter((item) => !item.leftAt).length}`,
  ].join('\n');
}

function towerDetails(defense: TowerDefenseDto): string {
  return [
    defense.title,
    `Вишка: ${defense.tower.name}`,
    `Статус: ${defense.status}`,
    `Підтвердили: ${defense.confirmedCount}`,
    `Готовність: ${defense.presentCount}/${defense.minimumGuardCount}`,
  ].join('\n');
}

function emptyPublishState(sourceModule: DiscordOrchestrationSourceModule, sourceId: string, channelLabel: string): DiscordPublishReadModel {
  return {
    sourceModule,
    sourceId,
    state: 'not_published',
    published: false,
    synced: false,
    messageExists: false,
    lastSyncedAt: null,
    channelLabel,
    error: null,
  };
}

function toPublishReadModel(sourceModule: DiscordOrchestrationSourceModule, sourceId: string, record: DiscordMessageRecord | null, channelLabel: string): DiscordPublishReadModel {
  if (!record) return emptyPublishState(sourceModule, sourceId, channelLabel);
  const syncStatus = projectionState(record.metadata.syncStatus);
  const syncError = syncStatus === 'sync_error' ? syncErrorBody(record.metadata.syncError) : null;
  return {
    sourceModule,
    sourceId,
    state: syncStatus,
    published: true,
    synced: syncStatus === 'synced',
    messageExists: Boolean(record.messageId),
    lastSyncedAt: record.syncedAt,
    channelLabel,
    error: syncError,
  };
}

function projectionState(value: unknown): DiscordProjectionSyncState {
  if (value === 'pending' || value === 'sync_error' || value === 'not_published') return value;
  return 'synced';
}

function syncErrorBody(value: unknown): { code: string; message: string } {
  if (value && typeof value === 'object') {
    const record = value as Record<string, unknown>;
    if (typeof record.code === 'string' && typeof record.message === 'string') return { code: record.code, message: record.message };
  }
  return { code: 'DISCORD_SYNC_FAILED', message: 'Discord-повідомлення не синхронізувалося. Натисни Повторити в Hub.' };
}

function labelFor(sourceModule: DiscordOrchestrationSourceModule): string {
  if (sourceModule === 'family_quests') return 'Квести';
  if (sourceModule === 'tower_defense') return 'Оборона вишок';
  return 'Події';
}

function formatDate(value: string): string {
  return new Intl.DateTimeFormat('uk-UA', {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone: 'Europe/Kyiv',
  }).format(new Date(value));
}
