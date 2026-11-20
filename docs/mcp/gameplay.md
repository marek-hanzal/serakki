# Gameplay handbook

How the engine runs what you author. Read the subtopics a design touches before combining systems. Saved writes: the `authoring-*` topics. Live proof: `board`. An authored relationship alone does not prove it works at runtime.

## Shared vocabulary

- **Item** definition (authored `itemUid`) vs **instance** (live `itemId`). Each instance has its own Counters, Intervals, Job and Inventories.
- **Outcome plan**: `{ type: "sequence", outcome: [...] }`, `{ type: "roll", roll: [{ chance, outcome: [...] }] }` or `{ type: "roll-set", sets: [...] }`. Used by Production Lines, Intervals and Apply/Receive branches (`gameplay-outcomes`).
- **Self**: the exact instance an operation acts on (the owner, or an Apply/Receive participant).
- **Condition**: an Item-local named boolean of Rules, referenced by UID from `available`, `runWhile` and `visible` gates (`gameplay-rules`).
- **Attempt**: every Production start, Interval pulse and Apply/Receive is atomic; any blocked step rolls the whole attempt back.
