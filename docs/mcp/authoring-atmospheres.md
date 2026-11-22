# Atmosphere authoring

Hint: atmosphere_collection atmosphere_read create_atmosphere edit_atmosphere delete_atmosphere atmosphereUid Space timeline

## Workflow

- Every Space requires an existing `atmosphereUid`. Reuse one from `atmosphere_collection` before creating another; omitting `lighting` on create gives the outdoor day/night preset.
- To change a timeline, read `atmosphere_read({ atmosphereUid })`, edit the returned `atmosphere.lighting` and send it whole; a supplied `lighting` replaces everything.
- The read also returns `referencedPhaseUids` (phases Rules reference, which cannot be removed) and `deletionBlockers` with the owning `spaceUid` or `itemUid`.

## Lighting timeline

Hint: AtmosphereLightingSchema AtmospherePhaseSchema phase blend frame shadowCapacity backgroundPeriodMs Background fog

- `lighting` is `{ shadowCapacity, backgroundPeriodMs?, phases: [...] }`. Read `AtmosphereLightingSchema` and the frame schemas for fields and ranges before writing.
- `phases: []` means no ambient light. One phase applies all day.
- Each phase is `{ uid, title, timeOfDayMs, frame, blend: { durationMs } }`. Phase starts use game milliseconds since midnight and must be unique and ascending. A new phase needs a fresh numeric `uid` (`overview` → UIDs).
- Keep a phase's `uid` when renaming or retiming it; Rules reference phases by UID and block removing a referenced phase.
- `blend.durationMs` is the fade into this phase in whole game milliseconds. It ends at this phase’s `timeOfDayMs` and can fill the interval from the preceding phase’s start, including across midnight. Zero switches immediately.
- A `frame` sets surface ceiling, Board and Item ambient, bloom and saturation, and optionally fog, Board AO (`boardOcclusionColor`; white or omitted disables it), a sun/moon body and a decorative Background.
- `backgroundPeriodMs` is the number of whole game milliseconds per Background tile repeat. Zero stops drift and 86,400,000 repeats once per game day.
- Background Materials count as references even when hidden.

Gameplay use: `atmosphere-phase` Rules (`gameplay-rules`) and the Atmosphere Outcome (`gameplay-outcomes`).
