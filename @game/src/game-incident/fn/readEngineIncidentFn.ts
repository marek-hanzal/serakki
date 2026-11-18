import { SerakkiAppVersion } from "~/application-version/constant/SerakkiAppVersion";
import type { GameConfig } from "~/game-config/type/GameConfig";
import type { CheckpointSchema } from "~/game-persistence/schema/CheckpointSchema";
import type { GameWorkerProtocolSchema } from "~/game-worker/schema/GameWorkerProtocolSchema";
import type { GameWorkerExecution } from "~/game-worker/type/GameWorkerExecution";
import type { GameDiagnosticHistory } from "~/game-incident/type/GameDiagnosticHistory";
import { formatGameIncidentTextBundleFn } from "~/game-incident/fn/formatGameIncidentTextBundleFn";
import { toDiagnosticValueResultFn } from "~/application-diagnostics/fn/toDiagnosticValueResultFn";
import type { DiagnosticRecordSchema } from "~/application-diagnostics/schema/DiagnosticRecordSchema";
import { readEngineDiagnosticRuntimeFn } from "~/game-incident/fn/readEngineDiagnosticRuntimeFn";
import { readEngineDiagnosticFailureFn } from "~/game-incident/fn/readEngineDiagnosticFailureFn";
import { readGameDiagnosticRecordFn } from "~/game-incident/fn/readGameDiagnosticRecordFn";

/** Explicit cold capture labels the native checkpoint directly; it never hydrates a TS Runtime. */
export const readEngineIncidentFn = ({
	config,
	checkpoint,
	identity,
	sessionId,
	restored,
	startedAt,
	capturedAt,
	history,
	records: retainedRecords,
	fatal,
}: {
	readonly config: GameConfig;
	readonly checkpoint: CheckpointSchema.Type;
	readonly identity: NonNullable<GameWorkerProtocolSchema.Open["diagnostics"]>;
	readonly sessionId: string;
	readonly restored: boolean;
	readonly startedAt: string;
	readonly capturedAt: string;
	readonly history: GameDiagnosticHistory;
	readonly records: readonly DiagnosticRecordSchema.Type[];
	readonly fatal: GameWorkerExecution.Snapshot["fatal"];
}): GameWorkerProtocolSchema.DiagnosticCapture => {
	const runtime = readEngineDiagnosticRuntimeFn({
		config,
		checkpoint,
	});
	const failure = readEngineDiagnosticFailureFn({
		config,
		checkpoint,
		fatal,
		observedAt: capturedAt,
	});
	const records = [
		...retainedRecords,
	];
	if (failure !== null) {
		// Quiet ticks still commit a new sequence. Never attribute older event receipts
		// to that checkpoint; a rejected request at the same sequence may follow them.
		const transition = history.entries.findLast(
			(entry) => entry.sequence === checkpoint.sequence && entry.events.length > 0,
		);
		const lastCommitted = toDiagnosticValueResultFn(
			{
				sequence: checkpoint.sequence,
				events: transition?.events.map((event) => event.details) ?? [],
				runtime,
			},
			14 * 1024,
		);
		records.push(
			readGameDiagnosticRecordFn({
				sessionId,
				failure,
				lastCommitted: lastCommitted.value,
				lastCommittedTruncated: lastCommitted.truncated || (transition?.truncated ?? false),
			}),
		);
	}
	return {
		checkpoint,
		text: formatGameIncidentTextBundleFn({
			capturedAt,
			runtime,
			diagnostics: {
				identity: {
					...identity,
					sessionId,
					applicationVersion: SerakkiAppVersion,
					restored,
					startedAt,
				},
				history,
				failure,
				source: {
					fileCount: 0,
					parsedRecords: 0,
					issues: [],
				},
			},
		}),
		records,
	};
};
