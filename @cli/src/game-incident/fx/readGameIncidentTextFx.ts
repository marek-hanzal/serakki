import { match } from "ts-pattern";
import { Effect } from "effect";

import { readGameIncidentFx } from "~cli/game-incident/fx/readGameIncidentFx";
import type { GameDiagnosticTextSection } from "~cli/game-incident/type/GameDiagnosticTextSection";

/** Reads one section from the fixed disposable incident text bundle. */
export const readGameIncidentTextFx = Effect.fn("readGameIncidentTextFx")(function* ({
	input,
	section,
}: {
	readonly input: string;
	readonly section: GameDiagnosticTextSection;
}) {
	const { text } = yield* readGameIncidentFx(input);
	return match(section)
		.with("summary", () => text.incident)
		.with("failure", () => text.failure)
		.with("history", () => text.history)
		.with("runtime", () => text.runtimeState)
		.with("all", () =>
			[
				text.incident,
				text.failure,
				text.history,
			].join("\n\n---\n\n"),
		)
		.exhaustive();
});
