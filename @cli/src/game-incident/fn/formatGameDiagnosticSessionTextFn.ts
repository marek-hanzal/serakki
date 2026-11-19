import { match } from "ts-pattern";
import { type GameDiagnosticSession } from "~/game-incident/type/GameDiagnosticSession";
import { type GameDiagnosticSessionTextSection } from "~cli/game-incident/type/GameDiagnosticSessionTextSection";
import { formatGameDiagnosticFailureTextFn } from "~/game-incident/fn/formatGameDiagnosticFailureTextFn";
import { formatGameDiagnosticHistoryTextFn } from "~/game-incident/fn/formatGameDiagnosticHistoryTextFn";
const formatSummaryFn = (session: GameDiagnosticSession) => {
	const { identity, source } = session;
	const failure = session.failure;
	const history = session.history;
	const firstSequence = history.entries[0]?.sequence;
	const lastSequence = history.entries.at(-1)?.sequence;
	return [
		"# Game diagnostic session",
		"",
		`- Session: ${identity.sessionId}`,
		`- Serakki application: ${identity.applicationVersion}`,
		...("packageId" in identity
			? [
					`- Package: ${identity.packageId}`,
					`- Content hash: ${identity.contentHash}`,
					`- Game version: ${identity.gameVersion}`,
					`- Serakki writer: ${identity.serakkiVersion}`,
				]
			: [
					`- Studio project: ${identity.projectId}`,
					`- Project revision: ${identity.projectRevision}`,
				]),
		`- Restored save: ${identity.restored ? "yes" : "no"}`,
		`- Started: ${identity.startedAt}`,
		...(failure === null
			? [
					"- Failure: none in the selected records",
				]
			: [
					`- Failure: ${failure.source} at sequence ${failure.sequence}`,
				]),
		`- History: ${history.entries.length} retained of ${history.totalEntries} semantic records${firstSequence === undefined ? "" : `, sequences ${firstSequence}–${lastSequence}`}`,
		`- Parsed records: ${source.parsedRecords} from ${source.fileCount} source file${source.fileCount === 1 ? "" : "s"}`,
		`- Input warnings: ${source.issues.length}`,
		...(source.issues.length === 0
			? []
			: [
					"",
					"## Input warnings",
					"",
					...source.issues.map(
						(issue) => `- Input ${issue.file}, line ${issue.line} — ${issue.message}`,
					),
				]),
	].join("\n");
};

/** Formats one selected diagnostic session as concise, stable Markdown-flavoured text. */
export const formatGameDiagnosticSessionTextFn = ({
	section,
	session,
}: {
	readonly section: GameDiagnosticSessionTextSection;
	readonly session: GameDiagnosticSession;
}): string => {
	return match(section)
		.with("summary", () => formatSummaryFn(session))
		.with("failure", () => formatGameDiagnosticFailureTextFn(session.failure))
		.with("history", () => formatGameDiagnosticHistoryTextFn(session.history))
		.with("all", () =>
			[
				formatSummaryFn(session),
				formatGameDiagnosticFailureTextFn(session.failure),
				formatGameDiagnosticHistoryTextFn(session.history),
			].join("\n\n---\n\n"),
		)
		.exhaustive();
};
