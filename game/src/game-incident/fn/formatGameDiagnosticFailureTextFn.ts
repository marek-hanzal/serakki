import { formatGameDiagnosticItemReferenceTextFn } from "~/game-incident/fn/formatGameDiagnosticItemReferenceTextFn";
import { formatGameDiagnosticValueTextFn } from "~/game-incident/fn/formatGameDiagnosticValueTextFn";
import { type GameDiagnosticFailure } from "~/game-incident/type/GameDiagnosticFailure";
export const formatGameDiagnosticFailureTextFn = (failure: GameDiagnosticFailure | null) => {
	if (failure === null)
		return "# Failure\n\nNo fatal failure was present in the selected records.";
	return [
		"# Failure",
		"",
		`- Source: ${failure.source}`,
		`- Sequence: ${failure.sequence}`,
		`- Observed: ${failure.observedAt}`,
		`- Error data truncated: ${failure.errorTruncated ? "yes" : "no"}`,
		`- Related item identities truncated: ${failure.relatedItemsTruncated ? "yes" : "no"}`,
		"",
		"## Related items",
		"",
		...(failure.relatedItems.length === 0
			? [
					"No item identity could be resolved from the failure.",
				]
			: failure.relatedItems.map(
					(item) => `- ${formatGameDiagnosticItemReferenceTextFn(item)}`,
				)),
		"",
		"## Error",
		"",
		formatGameDiagnosticValueTextFn(failure.error),
	].join("\n");
};
