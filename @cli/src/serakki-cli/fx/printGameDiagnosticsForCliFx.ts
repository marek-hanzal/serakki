import { Console, Effect } from "effect";

import type { GameDiagnosticSchema } from "~studio/game-config-diagnostic/schema/GameDiagnosticSchema";
import { DiagnosticSeverityEnumSchema } from "~studio/game-config-diagnostic/schema/DiagnosticSeverityEnumSchema";
import { readGameDiagnosticPresentationFn } from "~studio/game-config-diagnostic/fn/readGameDiagnosticPresentationFn";

const printGameDiagnosticForCliFn = (diagnostic: GameDiagnosticSchema.Type) => {
	const presentation = readGameDiagnosticPresentationFn(diagnostic);
	const location = [
		diagnostic.source,
		diagnostic.path.length > 0 ? diagnostic.path.join(".") : undefined,
	]
		.filter((value) => value !== undefined)
		.join(":");
	const heading = `${diagnostic.severity.toUpperCase()} ${diagnostic.code} — ${presentation.title}`;
	const context = presentation.context === undefined ? "" : ` [${presentation.context}]`;
	const suffix = location.length === 0 ? "" : ` (${location})`;

	return `${heading}${context}${suffix}\n  ${presentation.detail}`;
};

/** Prints canonical diagnostics for CLI consumers without changing their data contract. */
export const printGameDiagnosticsForCliFx = Effect.fn("printGameDiagnosticsForCliFx")(function* ({
	diagnostics,
	silent,
}: {
	readonly diagnostics: ReadonlyArray<GameDiagnosticSchema.Type>;
	readonly silent: boolean;
}) {
	for (const diagnostic of diagnostics) {
		if (diagnostic.severity === DiagnosticSeverityEnumSchema.enum.Warning) {
			if (!silent) yield* Console.warn(printGameDiagnosticForCliFn(diagnostic));
		} else {
			yield* Console.error(printGameDiagnosticForCliFn(diagnostic));
		}
	}
});
