import { Clock, Effect, Exit } from "effect";
import { SerakkiAppVersion } from "~shared/SerakkiAppMetadata";
import type { GameConfig } from "~/game-config/type/GameConfig";
import type { GameSession } from "~/game-session/type/GameSession";
import type { GameWorkerProtocolSchema } from "~/game-worker/schema/GameWorkerProtocolSchema";
import type { DiagnosticRecordSchema } from "~/application-diagnostics/schema/DiagnosticRecordSchema";
import type { GameDiagnosticHistoryEntrySchema } from "~/game-incident/schema/GameDiagnosticHistoryEntrySchema";
import type { GameDiagnosticFailure } from "~/game-incident/type/GameDiagnosticFailure";
import { GAME_DIAGNOSTIC_HISTORY_LIMIT } from "~/game-incident/constant/GAME_DIAGNOSTIC_HISTORY_LIMIT";
import { readGameDiagnosticHistoryEntryFn } from "~/game-incident/fn/readGameDiagnosticHistoryEntryFn";
import { readGameDiagnosticTransitionSignatureFn } from "~/game-incident/fn/readGameDiagnosticTransitionSignatureFn";
import { readGameDiagnosticRelatedItemsResultFn } from "~/game-incident/fn/readGameDiagnosticRelatedItemsResultFn";
import { readGameDiagnosticRuntimeFn } from "~/game-incident/fn/readGameDiagnosticRuntimeFn";
import { readGameDiagnosticRecordFn } from "~/game-incident/fn/readGameDiagnosticRecordFn";
import { formatGameIncidentTextBundleFn } from "~/game-incident/fn/formatGameIncidentTextBundleFn";
import { toDiagnosticValueResultFn } from "~/application-diagnostics/fn/toDiagnosticValueResultFn";
import { toDiagnosticValueFn } from "~/application-diagnostics/fn/toDiagnosticValueFn";
import type { GameSessionNotRunningError } from "~/game-session/error/GameSessionNotRunningError";
import { TickFx } from "~/game-tick/service/TickFx";

export namespace createGameWorkerDiagnosticsFx {
	export interface Output {
		readonly captureFx: Effect.Effect<
			GameWorkerProtocolSchema.DiagnosticCapture,
			GameSessionNotRunningError
		>;
	}
}

/** Bounded evidence lives beside canonical state; only an explicit capture crosses the transport. */
export const createGameWorkerDiagnosticsFx = Effect.fn("createGameWorkerDiagnosticsFx")(function* ({
	config,
	session,
	sessionId,
	identity,
	restored,
}: {
	readonly config: GameConfig;
	readonly session: Pick<
		GameSession,
		| "readFn"
		| "readCheckpointFx"
		| "getFatalErrorFn"
		| "getTransitionSnapshotFn"
		| "subscribeTransitionsFn"
	>;
	readonly sessionId: string;
	readonly identity: NonNullable<GameWorkerProtocolSchema.Open["diagnostics"]>;
	readonly restored: boolean;
}) {
	const clock = yield* Clock.Clock;
	const startedAt = new Date(clock.currentTimeMillisUnsafe()).toISOString();
	const history: GameDiagnosticHistoryEntrySchema.Type[] = [];
	const records: DiagnosticRecordSchema.Type[] = [];
	let totalEntries = 0;
	let previousSignature: string | undefined;
	let previousObservedAtMs: number | undefined;
	const recordFn = (record: DiagnosticRecordSchema.Type) => {
		records.push(record);
		if (records.length > 127) records.shift();
	};
	const unsubscribeTransitionsFn = session.subscribeTransitionsFn((transition) => {
		try {
			const signature = readGameDiagnosticTransitionSignatureFn(transition);
			if (signature === previousSignature && transition.events.length === 0) return;
			previousSignature = signature;
			const observedAtMs = clock.currentTimeMillisUnsafe();
			const entry = readGameDiagnosticHistoryEntryFn({
				config,
				transition,
				observedAt: new Date(observedAtMs).toISOString(),
				elapsedSincePreviousMs:
					previousObservedAtMs === undefined
						? null
						: Math.max(0, observedAtMs - previousObservedAtMs),
			});
			previousObservedAtMs = observedAtMs;
			totalEntries += 1;
			history.push(entry);
			if (history.length > GAME_DIAGNOSTIC_HISTORY_LIMIT) history.shift();
			for (const event of transition.events) {
				if (event.type !== "job:aborted") continue;
				const { type, ...details } = event;
				recordFn({
					category: [
						"game",
						"removal",
					],
					event: type,
					level: "info",
					sessionId,
					data: {
						sequence: transition.sequence,
						...details,
					},
				});
			}
		} catch (cause) {
			recordFn({
				category: [
					"game",
					"diagnostics",
				],
				event: "transition-record-failed",
				level: "error",
				sessionId,
				data: {
					cause: toDiagnosticValueFn(cause),
				},
			});
		}
	});
	const tick = session.readFn(TickFx);
	const unsubscribePerformanceFn = Exit.isSuccess(tick)
		? tick.value.subscribePerformanceFn((sample) =>
				recordFn({
					category: [
						"game",
						"performance",
					],
					event: "tick-performance",
					level: "info",
					sessionId,
					data: {
						...sample,
					},
				}),
			)
		: () => undefined;
	yield* Effect.addFinalizer(() =>
		Effect.sync(() => {
			unsubscribeTransitionsFn();
			unsubscribePerformanceFn();
		}),
	);
	return {
		captureFx: Effect.gen(function* () {
			const checkpoint = yield* session.readCheckpointFx;
			const transition = session.getTransitionSnapshotFn();
			const fatal = session.getFatalErrorFn();
			const capturedAt = new Date(clock.currentTimeMillisUnsafe()).toISOString();
			const error = toDiagnosticValueResultFn(fatal, 24 * 1024);
			const related = readGameDiagnosticRelatedItemsResultFn({
				config,
				transition,
				value: fatal,
			});
			const failure: GameDiagnosticFailure | null =
				fatal === null
					? null
					: {
							source: fatal.source,
							sequence: transition.sequence,
							observedAt: capturedAt,
							error: error.value,
							errorTruncated: error.truncated,
							relatedItems: related.items,
							relatedItemsTruncated: related.truncated,
						};
			const runtime = readGameDiagnosticRuntimeFn({
				config,
				runtime: transition.runtime,
			});
			const lastCommitted = toDiagnosticValueResultFn(
				{
					sequence: transition.sequence,
					events: transition.events,
					runtime,
				},
				14 * 1024,
			);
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
						history: {
							retainedLimit: GAME_DIAGNOSTIC_HISTORY_LIMIT,
							totalEntries,
							entries: [
								...history,
							],
						},
						failure,
						source: {
							fileCount: 0,
							parsedRecords: 0,
							issues: [],
						},
					},
				}),
				records:
					failure === null
						? [
								...records,
							]
						: [
								...records,
								readGameDiagnosticRecordFn({
									sessionId,
									failure,
									lastCommitted: lastCommitted.value,
									lastCommittedTruncated: lastCommitted.truncated,
								}),
							],
			};
		}),
	} satisfies createGameWorkerDiagnosticsFx.Output;
});
