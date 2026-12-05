# Design (outline, not for implementation yet)

## Context

The backend already owns a Discord client (`discord.js` 14.27.0) with Guilds, GuildMessages, GuildMembers and MessageContent intents. Voice needs the voice-states intent and a voice library; neither is installed or enabled. Nothing in this change may connect to Discord during development or tests.

## Decisions (proposed)

1. **Feature flag and dry run.** `TOWER_VOICE_ENABLED=false` by default; `TOWER_VOICE_DRY_RUN=true` logs the planned tour (channels, text, times) without connecting. Dry run is the only mode used in development and CI.
2. **Allowlist.** Only voice channels explicitly allowed in project Discord bindings; a channel is announced to only if it currently has at least one non-bot member; empty channels are skipped.
3. **Tour.** Sequential, one channel at a time: connect, play the short message, disconnect, wait a small gap, next channel. A global timeout bounds the whole tour; any error disconnects and moves on.
4. **Messages.** Short templated text per reminder kind (КД ends in N minutes, КД ended, repair needed). The text is produced from the same domain data as Hub and text reminders; no new source of truth.
5. **Schedule and anti-spam.** Offsets are configurable (owner example 10, 8, 5 minutes). Per tower and offset one announcement; per channel a minimum interval; a global hourly cap; quiet hours; a manual "mute" switch; no repeat after a КД correction unless the new end time moves the offset.
6. **Speech source.** Options: a text-to-speech service (cost, licence, privacy of text), pre-recorded clips, or a local engine. **Owner decision.** No audio is generated before that.
7. **Permissions.** Bot needs View Channel, Connect, Speak in allowed channels only; no moderation rights.
8. **Observability.** Structured logs of each tour step; no message content beyond the template id.

## Risks

- Joining channels can disturb users → flag off, allowlist, quiet hours, opt-out.
- Discord rate limits and voice connection failures → timeouts, backoff, skip.
- Cost and licence of speech synthesis → owner decision, none before.
- Hosting: voice needs a stable network path and extra native or WASM dependencies → evaluate on a throwaway environment first.

## Test Plan (future)

Scheduler and tour ordering with fakes (no Discord): skips empty channels, respects allowlist, rate limits, quiet hours, offsets, no duplicates after a КД correction; dry-run produces the expected plan; flag off performs no connection (asserted by a spy). A live trial only with the owner's explicit approval and on a test channel.
