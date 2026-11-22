# Gameplay model

How the engine runs what you author. Read the `gameplay-*` topics a design touches before combining systems; saved writes are the `authoring-*` topics and live proof is `board`. An authored relationship alone does not prove it works at runtime.

## Shared vocabulary

- **Item** definition (authored `itemUid`) vs **instance** (live `itemId`). Each instance has its own Counters, Intervals, Job and Inventories.
- **Outcome plan**: `{ type: "sequence", outcome: [...] }`, `{ type: "roll", roll: [{ chance, outcome: [...] }] }` or `{ type: "roll-set", sets: [...] }`. Used by Production Lines, Intervals and Apply/Receive branches (`gameplay-outcomes`).
- **Self**: the exact instance an operation acts on (the owner, or an Apply/Receive participant).
- **Condition**: an Item-local named boolean of Rules, referenced by UID from `available`, `runWhile` and `visible` gates (`gameplay-rules`).
- **Attempt**: every Production start, Interval pulse and Apply/Receive is atomic; any blocked step rolls the whole attempt back.

## World time

- Every Space and Inventory shares one world clock in whole game milliseconds. Midnight is `0`, 06:00 is `21600000`, and noon is `43200000`.
- `start.timeOfDayMs` sets the clock for a new game. Saves keep the current time.
- At normal speed a full day lasts 64 real minutes; pausing stops it and Speed up accelerates it.
- Time Outcome `{ type: "time", timeOfDayMs: 21600000 }` jumps the clock to 06:00. This assignment works in any Outcome plan.
- A jump does not advance Jobs, Interval timers or Atmosphere transitions. If several Time Outcomes run in one Tick, the last wins.
- Conditions read the time pinned at the start of their operation; later operations see the new time.
- Time-of-day Rules: `gameplay-rules`.

## Items

- An Item definition sets behavior and presentation; each placed copy is an independent instance with its own Counters, Intervals, Job and Inventories.
- Every Item has `ui` and `trigger`, chosen independently.
- `ui: "detail"` shows information only; `"action"` shows the single Production recipe as one action; `"production"` lists all visible recipes for the player to pick.
- `trigger: "open"` opens the `ui` on click; `"action"` starts the single recipe immediately and opens the `ui` instead when the recipe is hidden, busy or cannot start.
- `"action"` in either field requires exactly one Production recipe; zero or several reject.
- `ui` and `trigger` never gate Intervals, Conditions, Apply/Receive or SFX.
- The Board shows timed Job progress for every Item regardless of `ui`.

## Item Artwork

- `artwork` is `{ materialUid, scale, alternatives? }`. `scale` (0.25–1) shrinks the image inside its tile without changing occupancy.
- `alternatives: [{ conditionUid, materialUid }]` are ordered appearance variants using that Item's Conditions. Per instance the first passing Condition wins; otherwise the base Material is shown.
- Variants change only appearance (including emission and Glow), never identity, Counters, Jobs or lighting.
- Production progress and Interval phases do not pick a variant by themselves. Author a Condition for each visual state, or Replace the Item with a different one.
- Edit variants with an ordinary `edit_items` `artwork` patch that keeps the base Material and scale.

## Item Lighting

- Omitted `lighting` = a passive shadow caster that emits no light.
- An emitter:

```js
lighting: {
  shadow: true, shadowOffset: { x: 0, y: 0 }, occlusionColor: '#241B30',
  source: { color: '#FFF0C8', intensity: 0.7, saturation: 1, radius: 5,
            itemTint: { color: '#FFF0C8', strength: 1.6 } }
}
```

- `shadow: false` stops the Item casting shadows; it still receives and emits light.
- `shadowOffset` shifts its shadows in percent of one tile (+X right, +Y down) without moving the image.
- `occlusionColor` tints the soft contact shadow under the image; `#FFFFFF` removes it. It can only darken.
- `source.intensity` 0–64 (Studio presets: Candle 0.18, Campfire 2.4, Torch 4, Fire 5). `radius` is in Board cells. `saturation` 0–2 (1 = unchanged). `itemTint.strength` 0–4 boosts nearby Item artwork.
- An `edit_items` patch replaces the whole `lighting` field; `lighting: null` returns to a passive caster.
