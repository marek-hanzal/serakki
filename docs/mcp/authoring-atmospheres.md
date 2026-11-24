# Atmosphere authoring

## Workflow

- Every Space requires an existing `atmosphereUid`. Reuse one from `atmosphere_collection` before creating another; omitting `lighting` on create gives the outdoor day/night preset.
- To change a timeline, edit the `atmosphere.lighting` returned by `atmosphere_read` and send it whole.

## Lighting timeline

- `lighting` is `{ shadowCapacity, backgroundPeriodMs?, phases: [...] }`. Read `AtmosphereLightingSchema` and the frame schemas for fields and ranges before writing.
- `phases: []` means no ambient light. One phase applies all day.
- Each phase is `{ uid, title, timeOfDayMs, frame, blend: { durationMs } }`. A new phase needs a fresh numeric `uid` (`overview` → UIDs).
- Keep a phase's `uid` when renaming or retiming it; Rules reference phases by UID and block removing a referenced phase.
- Background Materials count as references even when hidden.

Gameplay use: `atmosphere-phase` Rules (`gameplay-rules`) and the Atmosphere Outcome (`gameplay-outcomes`).
