import { SerakkiAppVersion } from "~shared/SerakkiAppMetadata";
import type { GameConfig } from "~/game-config/type/GameConfig";
import type { CheckpointSchema } from "~/game-persistence/schema/CheckpointSchema";
import type { GameWorkerProtocolSchema } from "~/game-worker/schema/GameWorkerProtocolSchema";
import type { GameWorkerExecution } from "~/game-worker/type/GameWorkerExecution";
import type { GameDiagnosticHistory } from "~/game-incident/type/GameDiagnosticHistory";
import { formatGameIncidentTextBundleFn } from "~/game-incident/fn/formatGameIncidentTextBundleFn";
import { toDiagnosticValueFn } from "~/application-diagnostics/fn/toDiagnosticValueFn";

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
	readonly fatal: GameWorkerExecution.Snapshot["fatal"];
}): GameWorkerProtocolSchema.DiagnosticCapture => {
	const state = checkpoint.state;
	const definitions = new Map(
		state.items.map((item) => [
			item.id,
			item.itemUid,
		]),
	);
	const referenceFn = (id: number) => {
		const uid = definitions.get(id);
		const item = uid === undefined ? undefined : config.itemById.get(uid);
		return {
			runtimeItemId: id,
			definition:
				item === undefined
					? null
					: {
							itemUid: item.uid,
							title: item.title,
						},
		};
	};
	return {
		checkpoint,
		text: formatGameIncidentTextBundleFn({
			capturedAt,
			runtime: {
				currentSpace: state.currentSpace,
				previousSpace: state.previousSpace,
				cheats: state.cheats,
				items: state.items.map((item) => ({
					item: referenceFn(item.id),
					schedule: item.schedule,
					location: toDiagnosticValueFn(item.location),
				})),
				jobs: state.jobs.map((job) => ({
					jobId: job.id,
					productionUid: job.productionUid,
					owner: referenceFn(job.ownerItemId),
					durationMs: job.durationMs,
					remainingMs: job.remainingMs,
				})),
			},
			diagnostics: {
				identity: {
					...identity,
					sessionId,
					applicationVersion: SerakkiAppVersion,
					restored,
					startedAt,
				},
				history,
				failure:
					fatal === null
						? null
						: {
								source: fatal.source,
								sequence: checkpoint.sequence,
								observedAt: capturedAt,
								error: toDiagnosticValueFn(fatal.cause),
								errorTruncated: false,
								relatedItems: [],
								relatedItemsTruncated: false,
							},
				source: {
					fileCount: 0,
					parsedRecords: 0,
					issues: [],
				},
			},
		}),
		records:
			fatal === null
				? []
				: [
						{
							category: [
								"game",
								"runtime",
							],
							event: "native-session-failed",
							level: "error",
							sessionId,
							data: {
								sequence: checkpoint.sequence,
								source: fatal.source,
								cause: toDiagnosticValueFn(fatal.cause),
							},
						},
					],
	};
};
