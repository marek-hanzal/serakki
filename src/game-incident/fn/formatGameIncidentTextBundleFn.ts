import { match, P } from "ts-pattern";
import { formatGameDiagnosticFailureTextFn } from "~/game-incident/fn/formatGameDiagnosticFailureTextFn";
import { formatGameDiagnosticHistoryTextFn } from "~/game-incident/fn/formatGameDiagnosticHistoryTextFn";
import { formatGameDiagnosticItemPointerTextFn } from "~/game-incident/fn/formatGameDiagnosticItemPointerTextFn";
import { formatGameDiagnosticItemReferenceTextFn } from "~/game-incident/fn/formatGameDiagnosticItemReferenceTextFn";
import { formatGameDiagnosticValueTextFn } from "~/game-incident/fn/formatGameDiagnosticValueTextFn";
import { type GameIncidentReport } from "~/game-incident/type/GameIncidentReport";
import { type GameIncidentTextBundle } from "~/game-incident/type/GameIncidentTextBundle";
const indentTextFn = (value: string) =>
	value
		.split("\n")
		.map((line) => `  ${line}`)
		.join("\n");

const formatRuntimeFn = (report: GameIncidentReport) => {
	const runtime = report.runtime;
	const lines = [
		"# Last committed runtime state",
		"",
		`- Current space: ${runtime.currentSpace}`,
		`- Previous space: ${runtime.previousSpace ?? "none"}`,
		`- Cheats enabled: ${runtime.cheats.enabled ? "yes" : "no"}`,
		`- Cheats ever enabled: ${runtime.cheats.everEnabled ? "yes" : "no"}`,
		`- Speed up: ${runtime.cheats.speedUpGameplay ? "yes" : "no"}`,
		`- Items: ${runtime.items.length}`,
		`- Jobs: ${runtime.jobs.length}`,
		`- Queued requests: ${runtime.queue.length}`,
		"",
		"## Items",
	];
	if (runtime.items.length === 0) lines.push("", "No runtime items.");
	for (const item of runtime.items) {
		lines.push(
			"",
			`### ${formatGameDiagnosticItemReferenceTextFn(item.item)}`,
			"",
			...(item.remainingDurationMs === undefined
				? []
				: [
						`- Remaining duration: ${item.remainingDurationMs} ms`,
					]),
			"- Location:",
			indentTextFn(formatGameDiagnosticValueTextFn(item.location)),
		);
	}
	lines.push("", "## Jobs", "");
	if (runtime.jobs.length === 0) lines.push("No active jobs.");
	for (const job of runtime.jobs) {
		lines.push(
			`- ${job.jobId} · line ${job.lineUid ?? job.executionUid} · owner ${formatGameDiagnosticItemPointerTextFn(job.owner)} · ${job.remainingMs}/${job.durationMs} ms remaining`,
		);
	}
	lines.push("", "## Queue", "");
	if (runtime.queue.length === 0) lines.push("No queued requests.");
	for (const request of runtime.queue) {
		lines.push(
			`- ${request.requestId} · execution ${request.executionUid} · owner ${formatGameDiagnosticItemPointerTextFn(request.owner)}`,
		);
	}
	lines.push("", "## Default Productions", "");
	if (runtime.defaultProductions.length === 0) lines.push("No explicit Default Productions.");
	for (const entry of runtime.defaultProductions) {
		lines.push(
			`- ${formatGameDiagnosticItemPointerTextFn(entry.owner)} · ${entry.productionUid ?? "disabled"}`,
		);
	}
	return lines.join("\n");
};

/** Renders one incident model into its fixed linked text bundle. */
export const formatGameIncidentTextBundleFn = (
	report: GameIncidentReport,
): GameIncidentTextBundle => {
	const { identity, history, failure, source } = report.diagnostics;
	const incident = [
		"# Serakki game incident",
		"",
		`- Captured: ${report.capturedAt}`,
		`- Serakki application: ${identity.applicationVersion}`,
		`- Session: ${identity.sessionId}`,
		...match(identity)
			.with(
				{
					packageId: P.select(),
				},
				(packageId, identity) => [
					`- Package: ${packageId}`,
					`- Content hash: ${identity.contentHash}`,
					`- Game version: ${identity.gameVersion}`,
					`- Serakki writer: ${identity.serakkiVersion}`,
				],
			)
			.otherwise((identity) => [
				`- Studio project: ${identity.projectId}`,
				`- Project revision: ${identity.projectRevision}`,
			]),
		`- Restored save: ${identity.restored ? "yes" : "no"}`,
		...(failure === null
			? [
					"- Failure: unavailable",
				]
			: [
					`- Failure: ${failure.source} at sequence ${failure.sequence}`,
				]),
		`- Semantic history: ${history.entries.length} retained of ${history.totalEntries}`,
		`- Input warnings: ${source.issues.length}`,
		"",
		"## Files",
		"",
		"- [Failure](./failure.md) — fatal source, related item identities and bounded error tree.",
		"- [Semantic history](./history.md) — bounded available events and identity deltas.",
		"- [Runtime state](./runtime-state.md) — complete latest committed runtime projection.",
		"- [Game configuration](./game.json) — exact configuration and version loaded by the failed session.",
		"- [Save](./save.serasave) — exact latest committed state for replay.",
		...(source.issues.length === 0
			? []
			: [
					"",
					"## Capture warnings",
					"",
					...source.issues.map(
						(issue) => `- Input ${issue.file}, line ${issue.line} — ${issue.message}`,
					),
				]),
	].join("\n");
	return {
		incident,
		failure: formatGameDiagnosticFailureTextFn(failure),
		history: formatGameDiagnosticHistoryTextFn(history),
		runtimeState: formatRuntimeFn(report),
	};
};
