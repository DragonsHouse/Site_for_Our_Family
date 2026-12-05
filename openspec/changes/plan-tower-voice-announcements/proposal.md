# Proposal

## Why

The owner wants, in the future, a Discord bot that walks through all permitted **occupied** voice channels of the shared Discord server, briefly announces tower reminders and leaves, so people who are in voice do not miss a protective КД ending or a repair. This change records the approved description and prerequisites. **It is a plan only. No voice connection, Discord mutation or dependency installation is allowed until separately approved.**

## Approved owner description (2026-12-05)

- The bot visits all **permitted, occupied** voice channels. With three occupied channels: join the first, announce briefly, leave; join the second, announce, leave; join the third, announce, leave. Empty channels are skipped.
- Reminders are configurable, for example 10, 8 and 5 minutes before a protective КД ends, and protected against spam.
- This is a separate future change; no real voice connection now.

## What Changes (when implemented, far later)

- A voice announcement worker behind a feature flag (off), a channel allowlist, a scheduler fed by the tower КД data, rate limits and quiet hours.
- A dry-run mode that logs what it would do without connecting.

## Capabilities

### New Capabilities
- `tower-voice-announcements`: scheduled, rate-limited spoken reminders in permitted occupied voice channels.

### Modified Capabilities
<!-- None -->

## Impact

- Future dependencies (voice library, a text-to-speech source), a Discord voice-state intent, new configuration. Cost and licence of speech synthesis need an owner decision. No impact now.
- Depends on: Quant tower КД data (`tower-kd-entry-and-conflicts`), reminder offsets, project Discord bindings.
