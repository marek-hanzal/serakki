# Build a mechanic

Choose a result you want, then follow its short setup.

| Make this happen | What you will use |
| --- | --- |
| [A lever opens a door](examples/lever-door.md) | Production, a Condition, a Reaction, and Replace. |
| [Water fills a pipe](examples/water-pipe.md) | Groups, directional Patterns, Reactions, and Replace. |
| [A hammer builds a house](examples/hammer-house.md) | A directional Merge, material Inputs, and a Target Item branch. |
| [A Space comes alive](examples/living-space.md) | Space Interval spawns wildlife; a Space Reaction changes the lighting. |

## More ideas from the same pieces

- **A seed grows only in sunlight:** [Illumination](rules.md#light-and-color) enables an Interval Line.
- **A lock opens under blue light:** a [Light color](rules.md#light-and-color) Condition triggers Replace.
- **A gate opens at night:** [Time fact](rules.md#time) supplies the Reaction’s Condition.
- **A torch burns out:** [Lifetime](gameplay.md#choose-a-trigger) runs a Line with Remove and Drop - Local → Ash.
- **A creature changes temporarily:** [Stack](outcomes.md#change-items) activates a form; Restore brings back the previous one.

> **Build the smallest version first.** One switch, one door, one test. Add sound, animation, alternate routes, and failure cases after the behavior is clear.
