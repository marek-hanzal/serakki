/** Shows the configured action without treating Outcomes as Line candidates. */
export const readInteractionActionSummaryFn = (
	action:
		| unknown[]
		| {
				readonly outcome: readonly unknown[];
		  }
		| undefined,
): string => {
	if (action === undefined) return "Not configured";
	if (Array.isArray(action)) return action.length === 1 ? "1 Line" : `${action.length} Lines`;
	const count = action.outcome.length;
	return count === 1 ? "1 Outcome" : `${count} Outcomes`;
};
