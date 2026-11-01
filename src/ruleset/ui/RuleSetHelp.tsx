import type { StudioPageHelp } from "~/authoring-shell/ui/StudioPageHelp";
import { Markdown } from "~/ui/ui/Markdown";

const patternHelp = `
## Board patterns

**Pattern** checks a fixed **3×3** arrangement around the starting cell. The center marks the origin and cannot be edited. Choose any of its eight neighbors, then set what that cell requires:

- **Item:** select an exact Item or a Group. Any direct occupant matching that selector is enough.
- **Anything:** require a direct Item occupant, regardless of its definition.
- **Nothing:** require no direct Item occupant.

Use **Ignore cell** to remove a neighbor's requirement. An unconfigured cell is ignored; it does not require an empty cell. Every configured neighbor must match, and at least one must be configured before Save.

Directions follow the Board: above stays above, with no rotation or mirroring. The check sees only direct Board occupants. Held materials, production inputs, queued work, reservations, deliveries and sleeping forms do not occupy a Pattern cell. Outside the Board or on a disabled cell, **Nothing** passes; **Anything** and an Item or Group requirement fail.

Use **Must not be met** to reverse the complete Pattern. It does not reverse each neighbor separately. The true and false hints describe the whole pattern before that NOT.
`;

export const RuleSetHelp = {
	rules: {
		title: "Building a RuleSet",
		content: (
			<Markdown>{`
## One group of requirements

RuleSets belong to the Item or Space definition you are editing. Open **Logic → RuleSets** for an Item, or the **RuleSets** section for a Space. They share that definition’s **Save** and **Discard** with every other section; there is no separate save for a RuleSet.

A RuleSet answers one question: **does every Rule in this group pass?** Give the group a name you will recognize when choosing it in a Condition.

For example, **Ready to cook** might require a burning campfire nearby **and** at least two potatoes. Having the potatoes without the fire is not enough. This is what **AND** means.

The Rule picker lists each Rule's full requirement below its number, including any NOT. Items and search areas are highlighted, with larger values for counts, limits and times.

## Add a Rule with +

Choose its kind when you add it. The kind stays fixed; to use a different kind, remove that Rule and add another. You can still change its settings, NOT and hints.

| Rule | What it checks |
| --- | --- |
| Fixed result | The requirement is always met or never met, regardless of what happens in the game. Choose **Always** or **Never**. |
| In Space | Whether the action's physical room uses the selected named Space definition. |
| Item exists | Whether the chosen Item can be found in the selected search area. |
| Exact item count | Whether there are exactly this many matching Items. **0** means none may be present. |
| Item count range | Whether the count falls between the chosen limits, including both ends. Leave one end empty for “at least” or “at most”. |
| In stack | Whether the Item being checked is sleeping in a stack, or belongs to an Inventory carried by a sleeping Item. The visible top does not count just because it has older forms underneath. |
| Pattern | Whether configured neighbors around the starting cell match a fixed 3×3 arrangement. |
| Illumination | Whether enough light reaches the starting cell, or whether it stays below a chosen limit. |
| Light color | Whether the combined incident light matches a chosen color within its tolerance. |
| Time fact | Whether a period or phase holds in the chosen Atmosphere’s cycle. |
| Time of day range | Whether the world clock is within the chosen game-time window. |
| Counter value | Whether an Item's Counter meets the numeric requirement. |

Choose the Item and search area for an Item check. The search-area menu explains where each option looks.

${patternHelp}

## Physical Space

**In Space** selects one named Space definition. A workshop can require **Workshop** whether it runs in the shared global room or any independent room bound to an Item. Item binding does not give a room a special gameplay meaning. This check follows the action's physical origin, including held material, rather than the room you are viewing. A reset may keep the same physical room identity and change its active definition; the check then uses that active definition. Space-owned Reactions, Interval and Lifetime do not offer this Rule: their executing Space definition is already known.

Choose **Must not be met** for the opposite. Ordinary true/false hints and AND/OR composition still apply. Moving ongoing work out of an allowed room pauses it through the usual live checks; returning resumes the same work. Resolve Rule references before deleting the selected Space.

## Light and time

**Illumination** checks the light reaching the starting cell, including the Space's ambient light and nearby lamps or fires. Set a minimum for “at least this much light”, a maximum for “no brighter than this”, or both for a band. Both limits are included. Leave the end you do not need empty.

For example, a minimum of **0.1** can require some light to work by. A maximum of **0** requires darkness. These are relative light levels, not percentages: **0** is no light, and a strong light can go above **1**. A glowing picture or bloom does not count as a light source on its own.

**Time fact** requires an **Atmosphere** and one of **Day**, **Night**, **Dawn**, **Dusk**, **Noon** or **Midnight**. It reads the shared game clock using that selected Atmosphere’s **Timing**. Day begins at Dawn (morning); Night begins at Dusk (evening). Special phases last for their authored duration, including windows crossing midnight. Starts are included and ends excluded; between windows none of the phase checks passes. Period and phase can hold together. Fixed and Off supply no cycle, so the check returns false before NOT. The selected calendar follows the action wherever it runs: checking Forest still checks Forest after entering a cave. Space assignments, runtime Atmosphere changes and travelling visual fronts do not affect it. Use the separate time range for explicit hours.

**Time of day range** follows the game's clock, not time spent waiting in real life. Enter **6** or **06:00** for six in the morning. Both ends are included: **06:00–18:00** accepts that daytime window, while **22:00–06:00** crosses midnight and accepts the night. Equal times match only that exact time; use **Fixed result → Always** if you want all day.

**Light color** checks the sum of ambient light and every overlapping local source at the starting cell. Choose a color or enter its six-digit HEX, then set **Tolerance** with the slider or number. For blue **#0000FF**, tolerance **20 color points** accepts nearby **#141EDC** (distance about **13.5 points**) and rejects red (distance about **1414.2 points**). A lamp's name or its picture cannot satisfy this check.

Studio shows color points: **15** stores radius **0.015**, **20** stores **0.02**. The saved tolerance is a distance in linear RGB after dividing each color by its strongest channel. It removes overall intensity and preserves HDR color proportions, rather than clipping channels at 1. It is not a percentage or a minimum brightness. **0** requires exact normalized equality; **1000 × √3 ≈ 1732.05 points** includes every color. The boundary is included. All nonzero neutral grays match white. Zero light is black: its distance from pure blue is **1000 points**, and from white **1732.05 points**. Add a separate **Illumination** Rule if the color must also be bright enough.

The preview square shows only the labelled hue's saturation/value slice. Accepted colors stay bright with white hatching, even at black; rejected colors are dimmed. Move **Preview hue** to see another slice without changing the target. The whole three-dimensional accepted range cannot fit into one square. Separate samples show target, nearby, boundary probes and just-outside colors along one direction, with their actual distance and result. A wide tolerance can leave no outside sample in that direction; black is isolated after normalization. Sample swatches approximate continuous linear RGB on screen. HEX targets use the same existing power-2.2 decoding as Engine light sources; the comparison is not a perceptual color-difference scale.

Use these checks together for something like **Daylight work**: the clock must be between **06:00 and 18:00**, and there must be enough light at the work site. Neither check needs you to choose an Item.

## Counter values

Counter definitions belong to Items; create them in an Item's **Logic → Counters** section. When adding a Rule, **Counter Value — Self** checks the exact Item running the action and is available only in Item-owned RuleSets. **Counter Value — Item** queries selected Items using the chosen Item definition and search area; at least one matching instance must pass. No matching instance means the Rule fails. Space-owned RuleSets use **Counter Value — Item**; they have no Self Item or Counter definitions and do not offer **In stack** or **In Space**.

Choose the Counter and enter a minimum, a maximum, or both. **At least** and **At most** include the boundary value; **More than** and **Less than** exclude it. For example, **Energy · More than 5** accepts 5.01 and rejects 5. Equal included bounds require the exact value. Values support two decimal places.

These checks compose with hints and NOT in the same way as other Rules. A Counter requirement checks a fact; use a **Counter outcome** to change the value. A missing Counter is a configuration error, not a value of zero.

Counter Rules may also control Influences. When an Influence changes a Counter's bound and clips its value at the end of a step, the resulting answer is used at the next step. The game performs one shared evaluation per step.

## Require the opposite

An **Item exists** Rule for a campfire requires the fire to be found when **Must be met** is selected. Choose **Must not be met** to require no matching fire instead. The generated description writes this as **NOT**; it reverses this one Rule, not the rest of the group.

## Write hints for the player

The two hints describe what the check found, **before NOT**:

- **Hint for true:** the fire was found — perhaps “The fire is too close.”
- **Hint for false:** it was not found — perhaps “Bring a burning campfire closer.”

Write the message that suits the story. “The answer waits among the trees” is just as valid as a direct instruction. Leave a hint empty when you want silence.

NOT keeps that explanation. If a nearby fire makes a negated Rule fail, its **true** hint still explains why. The same is true when a Condition negates the whole RuleSet.

## Order and reuse

Use the arrows to move Rules and Duplicate to copy one. When the group fails, its first failing Rule supplies the hint. When it passes, the first Rule supplies it. An empty selected hint stays empty, so put the most useful check first.

Keep at least one Rule before saving the owning Item or Space. Several Conditions in that same definition can use the same RuleSet; editing that group updates all of those uses. Other Item and Space definitions keep their own logic. Removing a group still used by a local Condition must be resolved before Save.
`}</Markdown>
		),
	},
	pattern: {
		title: "Board patterns",
		content: <Markdown>{patternHelp}</Markdown>,
	},
} satisfies Record<"rules" | "pattern", StudioPageHelp.Content>;
