/** Enumerates actual result groups without inventing gates, weight or authored wrappers. */
export const readOutcomeSetsFn = <
	Group extends {
		readonly type: "sequence" | "roll";
	} = never,
	Set extends {
		readonly type: "sequence" | "roll";
	} = never,
>(
	outcome:
		| Group
		| {
				readonly type: "roll-set";
				readonly sets: readonly Set[];
		  }
		| undefined,
): readonly (Group | Set)[] => {
	// Native narrowing retains each caller's concrete canonical or incomplete-draft group type.
	if (outcome === undefined) return [];
	if (outcome.type === "roll-set") return outcome.sets;
	return [
		outcome,
	];
};
