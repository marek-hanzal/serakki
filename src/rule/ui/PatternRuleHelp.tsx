import { Markdown } from "~/ui/ui/Markdown";

export const PatternRuleHelp = (
	<Markdown>{`
## Board patterns

**Pattern** checks a fixed **3×3** arrangement around the starting cell. The center marks the origin and cannot be edited. Choose any of its eight neighbors, then set what that cell requires:

- **Item:** select an exact Item or a Group. Any direct occupant matching that selector is enough.
- **Anything:** require a direct Item occupant, regardless of its definition.
- **Nothing:** require no direct Item occupant.

Use **Ignore cell** to remove a neighbor's requirement. An unconfigured cell is ignored; it does not require an empty cell. Every configured neighbor must match, and at least one must be configured before Save.

Directions follow the Board: above stays above, with no rotation or mirroring. The check sees only direct Board occupants. Held materials, production inputs, queued work, reservations and deliveries do not occupy a Pattern cell. Outside the Board or on a disabled cell, **Nothing** passes; **Anything** and an Item or Group requirement fail.

Use **Must not be met** to reverse the complete Pattern. It does not reverse each neighbor separately. Use the Rule’s hint to explain why the pattern blocks the Condition.
`}</Markdown>
);
