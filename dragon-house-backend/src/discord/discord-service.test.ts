import { ChannelType, Events, PermissionFlagsBits, TextChannel } from 'discord.js';
import { EventEmitter } from 'node:events';
import { describe, expect, it, vi } from 'vitest';
import { createTestConfig } from '../test/test-config.js';
import { DiscordService, isTrustedDiscordSource } from './discord-service.js';

const channelId = 'configured-channel';

describe('DiscordService channel access validation', () => {
  it('rejects a configured channel when ViewChannel is missing', async () => {
    const service = serviceWithChannel([]);

    await expect(service.validateChannelAccess(channelId)).resolves.toMatchObject({
      ok: false,
      code: 'DISCORD_CHANNEL_PERMISSION_MISSING',
      missingPermissions: expect.arrayContaining(['ViewChannel']),
    });
  });

  it('rejects a configured channel when SendMessages is missing', async () => {
    const service = serviceWithChannel(['ViewChannel', 'ReadMessageHistory', 'EmbedLinks']);

    await expect(service.validateChannelAccess(channelId)).resolves.toMatchObject({
      ok: false,
      code: 'DISCORD_CHANNEL_PERMISSION_MISSING',
      missingPermissions: ['SendMessages'],
    });
  });

  it('rejects a configured channel when ReadMessageHistory is missing', async () => {
    const service = serviceWithChannel(['ViewChannel', 'SendMessages', 'EmbedLinks']);

    await expect(service.validateChannelAccess(channelId)).resolves.toMatchObject({
      ok: false,
      code: 'DISCORD_CHANNEL_PERMISSION_MISSING',
      missingPermissions: ['ReadMessageHistory'],
    });
  });

  it('rejects a configured channel when EmbedLinks is missing', async () => {
    const service = serviceWithChannel(['ViewChannel', 'SendMessages', 'ReadMessageHistory']);

    await expect(service.validateChannelAccess(channelId)).resolves.toMatchObject({
      ok: false,
      code: 'DISCORD_CHANNEL_PERMISSION_MISSING',
      missingPermissions: ['EmbedLinks'],
    });
  });

  it('allows a configured text channel when all required permissions are present', async () => {
    const service = serviceWithChannel(['ViewChannel', 'SendMessages', 'ReadMessageHistory', 'EmbedLinks']);

    await expect(service.validateChannelAccess(channelId)).resolves.toEqual({
      ok: true,
      channelId,
      requiredPermissions: ['ViewChannel', 'SendMessages', 'ReadMessageHistory', 'EmbedLinks'],
      missingPermissions: [],
    });
  });

  it('does not allow an arbitrary unconfigured channel even when fetchable', async () => {
    const service = serviceWithChannel(['ViewChannel', 'SendMessages', 'ReadMessageHistory', 'EmbedLinks']);

    await expect(service.validateChannelAccess('random-channel')).resolves.toMatchObject({
      ok: false,
      code: 'DISCORD_CHANNEL_NOT_ALLOWED',
    });
  });
});

describe('isTrustedDiscordSource', () => {
  it('accepts a configured trusted bot author', () => {
    const config = createTestConfig({ discord: { trustedBotUserId: 'bot-1' } });

    expect(isTrustedDiscordSource(config, messageSource({ authorId: 'bot-1' }))).toBe(true);
  });

  it('rejects random members and unconfigured trust', () => {
    const trusted = createTestConfig({ discord: { trustedBotUserId: 'bot-1' } });
    const unconfigured = createTestConfig();

    expect(isTrustedDiscordSource(trusted, messageSource({ authorId: 'member-1' }))).toBe(false);
    expect(isTrustedDiscordSource(unconfigured, messageSource({ authorId: 'bot-1' }))).toBe(false);
  });

  it('accepts configured application or webhook identities', () => {
    const config = createTestConfig({ discord: { trustedApplicationId: 'app-1', trustedWebhookId: 'webhook-1' } });

    expect(isTrustedDiscordSource(config, messageSource({ authorId: 'other', applicationId: 'app-1' }))).toBe(true);
    expect(isTrustedDiscordSource(config, messageSource({ authorId: 'other', webhookId: 'webhook-1' }))).toBe(true);
  });
});

describe('Discord gateway connection health (M3)', () => {
  function emitter(service: DiscordService): EventEmitter {
    return (service as unknown as { client: EventEmitter }).client;
  }

  it('reports connected again after a session resume without a new identify', () => {
    const service = new DiscordService(createTestConfig());
    const client = emitter(service);

    client.emit(Events.ClientReady);
    const connectedAt = service.getStatus().lastConnectedAt;
    client.emit(Events.ShardDisconnect, { code: 1006 }, 0);
    client.emit(Events.ShardReconnecting, 0);
    expect(service.isConnected).toBe(false);

    client.emit(Events.ShardResume, 0, 7);

    expect(service.isConnected).toBe(true);
    expect(service.getStatus()).toMatchObject({ status: 'connected', lastError: null, lastConnectedAt: connectedAt });
  });

  it('stays not connected after a disconnect that is never resumed', () => {
    const service = new DiscordService(createTestConfig());
    const client = emitter(service);

    client.emit(Events.ClientReady);
    client.emit(Events.ShardDisconnect, { code: 1006 }, 0);

    expect(service.isConnected).toBe(false);
    expect(service.getStatus().status).toBe('error');
  });

  it('treats a resume without a previous ready event as connected and records the time', () => {
    const service = new DiscordService(createTestConfig());

    emitter(service).emit(Events.ShardResume, 0, 0);

    expect(service.isConnected).toBe(true);
    expect(service.getStatus().lastConnectedAt).not.toBeNull();
  });

  it('does not let a late resume hide a later explicit disconnect', () => {
    const service = new DiscordService(createTestConfig());
    const client = emitter(service);

    client.emit(Events.ShardResume, 0, 1);
    client.emit(Events.ShardDisconnect, { code: 1006 }, 0);

    expect(service.isConnected).toBe(false);
  });

  it('uses the client readiness when the stored status missed an event, but an explicit error still wins', () => {
    const service = new DiscordService(createTestConfig());
    const client = emitter(service) as unknown as { isReady: () => boolean } & EventEmitter;
    client.isReady = () => true;

    expect(service.isConnected).toBe(true);

    client.emit(Events.ShardDisconnect, { code: 1006 }, 0);

    expect(service.isConnected).toBe(false);
  });

  it('is not connected when the client is not ready and no event was seen', () => {
    const service = new DiscordService(createTestConfig());

    expect(service.isConnected).toBe(false);
  });
});

describe('Discord interaction reliability', () => {
  it('handles a duplicate interaction only once and contains handler and edit failures', async () => {
    const service = new DiscordService(createTestConfig());
    const client = new EventEmitter();
    (service as unknown as { client: EventEmitter }).client = client;
    const handler = vi.fn(async () => { throw new Error('token=do-not-leak SQL failure'); });
    const interaction = fakeButtonInteraction();
    service.registerButtonInteractionHandler(handler);

    client.emit('interactionCreate', interaction);
    client.emit('interactionCreate', interaction);
    await flushEvents();

    expect(handler).toHaveBeenCalledTimes(1);
    expect(interaction.deferReply).toHaveBeenCalledTimes(1);
    expect(interaction.editReply).toHaveBeenCalledTimes(1);
    expect(interaction.editReply.mock.calls[0]?.[0].content).not.toContain('do-not-leak');
  });

  it('does not execute a business handler when Discord acknowledgement fails', async () => {
    const service = new DiscordService(createTestConfig());
    const client = new EventEmitter();
    (service as unknown as { client: EventEmitter }).client = client;
    const handler = vi.fn(async () => ({ content: 'done', ok: true, ephemeral: true, action: 'join' }));
    const interaction = fakeButtonInteraction({ deferReply: vi.fn(async () => { throw new Error('Unknown interaction'); }) });
    service.registerButtonInteractionHandler(handler);

    client.emit('interactionCreate', interaction);
    await flushEvents();

    expect(handler).not.toHaveBeenCalled();
    expect(interaction.editReply).not.toHaveBeenCalled();
  });

  it('does not retry a business operation when editing the Discord response fails', async () => {
    const service = new DiscordService(createTestConfig());
    const client = new EventEmitter();
    (service as unknown as { client: EventEmitter }).client = client;
    const handler = vi.fn(async () => ({ content: 'done', ok: true, ephemeral: true, action: 'join' }));
    const interaction = fakeButtonInteraction({ editReply: vi.fn(async () => { throw new Error('expired interaction'); }) });
    service.registerButtonInteractionHandler(handler);

    client.emit('interactionCreate', interaction);
    await flushEvents();

    expect(handler).toHaveBeenCalledTimes(1);
    expect(interaction.editReply).toHaveBeenCalledTimes(1);
  });
});

function fakeButtonInteraction(overrides: { deferReply?: ReturnType<typeof vi.fn>; editReply?: ReturnType<typeof vi.fn> } = {}) {
  return {
    id: 'interaction-1',
    guildId: 'guild-1',
    channelId: 'channel-1',
    customId: 'dh:quests:join:quest-1',
    message: { id: 'message-1' },
    user: { id: 'discord-user-1' },
    isButton: () => true,
    isChatInputCommand: () => false,
    deferReply: overrides.deferReply ?? vi.fn(async () => undefined),
    editReply: overrides.editReply ?? vi.fn(async () => undefined),
  };
}

async function flushEvents(): Promise<void> {
  await new Promise<void>((resolve) => setImmediate(resolve));
}

type RequiredPermissionName = 'ViewChannel' | 'SendMessages' | 'ReadMessageHistory' | 'EmbedLinks' | 'AttachFiles';

function serviceWithChannel(permissionNames: RequiredPermissionName[]) {
  const service = new DiscordService(createTestConfig({
    discord: {
      clientId: 'client-id',
      clientSecret: 'client-secret',
      botToken: 'bot-token',
      redirectUri: 'http://localhost/discord',
      guildId: 'guild-id',
      channels: { questAnnouncements: channelId },
    },
  }));
  const allowedFlags = new Set(permissionNames.map((name) => permissionFlag(name)));
  const channel = Object.assign(Object.create(TextChannel.prototype), {
    type: ChannelType.GuildText,
    guild: {
      members: {
        me: { id: 'bot-member' },
        fetchMe: async () => ({ id: 'bot-member' }),
      },
    },
    permissionsFor: () => ({
      has: (flag: bigint) => allowedFlags.has(flag),
    }),
  }) as TextChannel;
  (service as unknown as { client: unknown }).client = {
    isReady: () => true,
    channels: {
      fetch: async () => channel,
    },
  };
  return service;
}

function messageSource(input: { authorId: string; applicationId?: string | null; webhookId?: string | null }) {
  return {
    author: { id: input.authorId },
    applicationId: input.applicationId ?? null,
    webhookId: input.webhookId ?? null,
  };
}

function permissionFlag(name: RequiredPermissionName): bigint {
  return {
    ViewChannel: PermissionFlagsBits.ViewChannel,
    SendMessages: PermissionFlagsBits.SendMessages,
    ReadMessageHistory: PermissionFlagsBits.ReadMessageHistory,
    EmbedLinks: PermissionFlagsBits.EmbedLinks,
    AttachFiles: PermissionFlagsBits.AttachFiles,
  }[name];
}
