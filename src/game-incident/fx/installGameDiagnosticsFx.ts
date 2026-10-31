import { isMatching, P } from "ts-pattern";
import { TickFx } from "~/game-tick/service/TickFx";
import { Clock, Effect, Exit } from "effect";
import { type DiagnosticRecordSchema } from "~/application-diagnostics/schema/DiagnosticRecordSchema";
import { SerakkiAppVersion } from "~shared/SerakkiAppMetadata";
import { type GameDirectoryDescriptor } from "~/game-catalog/type/GameDirectoryDescriptor";
import { toDiagnosticValueFn } from "~/application-diagnostics/fn/toDiagnosticValueFn";
import { toDiagnosticValueResultFn } from "~/application-diagnostics/fn/toDiagnosticValueResultFn";
import { ApplicationDiagnostics } from "~/application-diagnostics/service/ApplicationDiagnostics";
import { GameIncidentStorage } from "~/installed-game/service/GameIncidentStorage";
import { encodeSerakkiSaveFn } from "~/game-persistence/fn/encodeSerakkiSaveFn";
import { fromRuntimeFn } from "~/game-persistence/fn/fromRuntimeFn";
import { type GameConfig } from "~/game-config/type/GameConfig";
import { GAME_DIAGNOSTIC_HISTORY_LIMIT } from "~/game-incident/constant/GAME_DIAGNOSTIC_HISTORY_LIMIT";
import { readGameDiagnosticHistoryEntryFn } from "~/game-incident/fn/readGameDiagnosticHistoryEntryFn";
import { readGameDiagnosticRelatedItemsResultFn } from "~/game-incident/fn/readGameDiagnosticRelatedItemsResultFn";
import { readGameDiagnosticTransitionSignatureFn } from "~/game-incident/fn/readGameDiagnosticTransitionSignatureFn";
import { readGameDiagnosticRuntimeFn } from "~/game-incident/fn/readGameDiagnosticRuntimeFn";
import { readGameDiagnosticRecordFn } from "~/game-incident/fn/readGameDiagnosticRecordFn";
import { type GameDiagnosticHistoryEntrySchema } from "~/game-incident/schema/GameDiagnosticHistoryEntrySchema";
import { type GameDiagnosticFailure } from "~/game-incident/type/GameDiagnosticFailure";
import { type GameIncidentReport } from "~/game-incident/type/GameIncidentReport";
import { type GameSession } from "~/game-session/type/GameSession";
import { writeLastGameIncidentFx } from "~/installed-game/fx/writeLastGameIncidentFx";
type GameDiagnosticsSession = Pick<
	GameSession,
	| "readFn"
	| "getFatalErrorFn"
	| "getTransitionSnapshotFn"
	| "subscribeFatalErrorFn"
	| "subscribeTransitionsFn"
>;

export namespace installGameDiagnosticsFx {
	export type Props = {
		readonly config: GameConfig;
		readonly restored: boolean;
		readonly runRendererEffectFn: <Value>(effect: Effect.Effect<Value, never, never>) => Value;
		readonly session: GameDiagnosticsSession;
	} & (
		| {
				readonly directory: GameDirectoryDescriptor;
				readonly incidentStorage: GameIncidentStorage;
		  }
		| {
				readonly projectId: string;
				readonly projectRevision: number;
		  }
	);
}

const fatalStateDiagnosticLengthLimit = 14 * 1_024;
const fatalErrorDiagnosticLengthLimit = 24 * 1_024;

export const installGameDiagnosticsFx = Effect.fn("installGameDiagnosticsFx")(function* (
	props: installGameDiagnosticsFx.Props,
) {
	const { config, restored, runRendererEffectFn, session } = props;
	const diagnostics = yield* ApplicationDiagnostics;
	const writeRecordFx = diagnostics.writeDiagnosticRecordFx;
	const clock = yield* Clock.Clock;
	const sessionId = crypto.randomUUID();
	const startedAtMs = yield* clock.currentTimeMillis;
	const startedAt = new Date(startedAtMs).toISOString();
	let closed = false;
	let latestSequence = 0;
	let previousSignature: string | undefined;
	let previousObservedAtMs: number | undefined;
	let totalHistoryEntries = 0;
	const transitionHistory: GameDiagnosticHistoryEntrySchema.Type[] = [];

	const sessionStartedRecord = {
		category: [
			"game",
			"session",
		],
		event: "session-started",
		level: "info",
		sessionId,
		data: {
			applicationVersion: SerakkiAppVersion,
			...(isMatching(
				{
					directory: P._,
				},
				props,
			)
				? {
						packageId: props.directory.packageId,
						contentHash: props.directory.contentHash,
						serakki: props.directory.serakki,
						gameVersion: props.directory.version,
					}
				: {
						projectId: props.projectId,
						projectRevision: props.projectRevision,
					}),
			restored,
			startedAt,
		},
	} satisfies DiagnosticRecordSchema.Type;
	yield* writeRecordFx(sessionStartedRecord, {
		flush: true,
	});

	const tick = session.readFn(TickFx);
	const unsubscribePerformanceFn = Exit.isSuccess(tick)
		? tick.value.subscribePerformanceFn((sample) => {
				if (closed) return;
				runRendererEffectFn(
					writeRecordFx({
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
				);
			})
		: () => undefined;

	const unsubscribeTransitionsFn = session.subscribeTransitionsFn((transition) => {
		try {
			latestSequence = transition.sequence;
			const signature = readGameDiagnosticTransitionSignatureFn(transition);
			if (signature === previousSignature && transition.events.length === 0) return;
			previousSignature = signature;
			const observedAtMs = clock.currentTimeMillisUnsafe();
			const entry = readGameDiagnosticHistoryEntryFn({
				config,
				elapsedSincePreviousMs:
					previousObservedAtMs === undefined
						? null
						: Math.max(0, observedAtMs - previousObservedAtMs),
				observedAt: new Date(observedAtMs).toISOString(),
				transition,
			});
			previousObservedAtMs = observedAtMs;
			totalHistoryEntries += 1;
			const record = readGameDiagnosticRecordFn({
				type: "transition",
				sessionId,
				history: entry,
				eventTypes: transition.events.map((event) => event.type),
			});
			transitionHistory.push(entry);
			if (transitionHistory.length > GAME_DIAGNOSTIC_HISTORY_LIMIT) {
				transitionHistory.splice(
					0,
					transitionHistory.length - GAME_DIAGNOSTIC_HISTORY_LIMIT,
				);
			}
			runRendererEffectFn(writeRecordFx(record));
			// Per-fact records survive the bounded semantic history's event cap.
			for (const event of transition.events) {
				if (
					!isMatching(
						{
							type: P.union("job:aborted", "item:discarded"),
						},
						event,
					)
				)
					continue;
				const { type, ...details } = event;
				runRendererEffectFn(
					writeRecordFx({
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
					}),
				);
			}
		} catch (cause) {
			runRendererEffectFn(
				writeRecordFx({
					category: [
						"renderer",
						"diagnostics",
					],
					event: "transition-record-failed",
					level: "error",
					sessionId,
					data: {
						cause: toDiagnosticValueFn(cause),
					},
				}),
			);
		}
	});
	const unsubscribeFatalFn = session.subscribeFatalErrorFn(() => {
		try {
			const fatal = session.getFatalErrorFn();
			const transition = session.getTransitionSnapshotFn();
			const observedAtMs = clock.currentTimeMillisUnsafe();
			const observedAt = new Date(observedAtMs).toISOString();
			const error = toDiagnosticValueResultFn(fatal, fatalErrorDiagnosticLengthLimit);
			const relatedItems = readGameDiagnosticRelatedItemsResultFn({
				config,
				transition,
				value: fatal,
			});
			const failure = {
				source: fatal?.source ?? "unknown",
				sequence: transition.sequence,
				observedAt,
				error: error.value,
				errorTruncated: error.truncated,
				relatedItems: relatedItems.items,
				relatedItemsTruncated: relatedItems.truncated,
			} satisfies GameDiagnosticFailure;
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
				fatalStateDiagnosticLengthLimit,
			);
			const fatalRecord = readGameDiagnosticRecordFn({
				type: "fatal",
				sessionId,
				failure,
				lastCommitted: lastCommitted.value,
				lastCommittedTruncated: lastCommitted.truncated,
			});
			runRendererEffectFn(
				writeRecordFx(fatalRecord, {
					flush: true,
				}),
			);
			// Board sessions have project identity and logs, but no installed game to capture.
			if (
				!isMatching(
					{
						directory: P._,
					},
					props,
				)
			)
				return;
			const { directory } = props;
			const report = {
				capturedAt: observedAt,
				diagnostics: {
					identity: {
						sessionId,
						applicationVersion: SerakkiAppVersion,
						packageId: directory.packageId,
						contentHash: directory.contentHash,
						gameVersion: directory.version,
						serakkiVersion: directory.serakki,
						restored,
						startedAt,
					},
					history: {
						retainedLimit: GAME_DIAGNOSTIC_HISTORY_LIMIT,
						totalEntries: totalHistoryEntries,
						entries: transitionHistory,
					},
					failure,
					source: {
						fileCount: 0,
						parsedRecords: 0,
						issues: [],
					},
				},
				runtime,
			} satisfies GameIncidentReport;
			runRendererEffectFn(
				writeLastGameIncidentFx({
					directory,
					config,
					saveBytes: encodeSerakkiSaveFn({
						version: directory.version,
						state: fromRuntimeFn({
							runtime: transition.runtime,
						}),
					}),
					report,
				}).pipe(Effect.provideService(GameIncidentStorage, props.incidentStorage)),
			);
		} catch (cause) {
			runRendererEffectFn(
				writeRecordFx({
					category: [
						"renderer",
						"diagnostics",
					],
					event: "fatal-record-failed",
					level: "error",
					sessionId,
					data: {
						cause: toDiagnosticValueFn(cause),
					},
				}),
			);
		}
	});

	return {
		sessionId,
		close: (reason: "discarded" | "saved") => {
			if (closed) return;
			closed = true;
			unsubscribePerformanceFn();
			unsubscribeFatalFn();
			unsubscribeTransitionsFn();
			runRendererEffectFn(
				writeRecordFx({
					category: [
						"game",
						"session",
					],
					event: "session-ended",
					level: "info",
					sessionId,
					data: {
						reason,
						sequence: latestSequence,
					},
				}),
			);
		},
	};
});
