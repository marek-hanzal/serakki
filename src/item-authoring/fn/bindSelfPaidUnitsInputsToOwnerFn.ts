import type { LineSchema } from "~/production-line/schema/LineSchema";

/** Self payment has no author-controlled target: the Studio binds its hidden query to the owner. */
export const bindSelfPaidUnitsInputsToOwnerFn = <Line extends Pick<LineSchema.Type, "input">>(
	lines: ReadonlyArray<Line>,
	ownerItemUid: string,
): Array<Omit<Line, "input"> & Pick<LineSchema.Type, "input">> =>
	lines.map((line) => ({
		...line,
		input: line.input.map((input) =>
			input.type === "units" && input.units.from === "self"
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
