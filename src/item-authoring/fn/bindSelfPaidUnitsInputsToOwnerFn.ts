import type { LineSchema } from "~/production-line/schema/LineSchema";

/** Self payment has no author-controlled target: the Editor binds its hidden query to the owner. */
export const bindSelfPaidUnitsInputsToOwnerFn = (
	lines: ReadonlyArray<LineSchema.Type>,
	ownerItemUid: string,
): LineSchema.Type[] =>
	lines.map((line) => ({
		...line,
		input: line.input.map((input) =>
			input.type === "units" && input.units?.from === "self"
				? {
						...input,
						query: {
							distance: "self" as const,
							selector: {
								type: "item" as const,
								itemUid: ownerItemUid,
							},
						},
					}
				: input,
		),
	}));
