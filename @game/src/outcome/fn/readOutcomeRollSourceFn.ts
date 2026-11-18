/** Resolution groups for direct sequences have no authored roll path. */
export const readOutcomeRollSourceFn = (
	group: {
		readonly type: "sequence" | "roll";
	},
	index: number,
): readonly (string | number)[] =>
	group.type === "roll"
		? [
				"roll",
				index,
			]
		: [];
