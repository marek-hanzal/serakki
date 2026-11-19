import { formatGameDiagnosticFailureTextFn } from "~/game-incident/fn/formatGameDiagnosticFailureTextFn";
import { formatGameDiagnosticHistoryTextFn } from "~/game-incident/fn/formatGameDiagnosticHistoryTextFn";
import { formatGameRuntimeDiffTextFn } from "~cli/game-incident/fn/formatGameRuntimeDiffTextFn";
import { type GameReplayReport } from "~cli/game-incident/type/GameReplayReport";
/** Formats a bounded production replay without dumping the complete runtime twice. */
export const formatGameReplayTextFn = (report: GameReplayReport): string => {
	const result =
		report.result === "fatal"
			? `Fatal failure reproduced after ${report.elapsedMs} ms.`
			: `No fatal failure was observed during the bounded ${report.elapsedMs} ms replay.`;
	return [
		"# Serakki game replay",
		"",
		result,
		"",
		`- Serakki application: ${report.applicationVersion}`,
		`- Package: ${report.packageId}`,
		`- Content hash: ${report.contentHash}`,
		`- Game version: ${report.gameVersion}`,
		`- Sequence: ${report.initialSequence} → ${report.finalSequence}`,
		`- Observed snapshots: ${report.observedSnapshots}`,
		`- Semantic transitions: ${report.semanticTransitions}`,
		"",
		formatGameRuntimeDiffTextFn({
			initial: report.initialRuntime,
			latest: report.finalRuntime,
		}),
		...(report.failure === null
			? []
			: [
					"",
					formatGameDiagnosticFailureTextFn(report.failure),
				]),
		"",
		formatGameDiagnosticHistoryTextFn(report.history),
	].join("\n");
};
