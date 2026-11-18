import { Clock, Effect } from "effect";
import { match, P } from "ts-pattern";
import { SerakkiAppVersion } from "~/application-version/constant/SerakkiAppVersion";
import type { GameDirectoryDescriptor } from "~/game-catalog/type/GameDirectoryDescriptor";
import type { GameConfig } from "~/game-config/type/GameConfig";
import type { GameWorkerProtocolSchema } from "~/game-worker/schema/GameWorkerProtocolSchema";
import { ApplicationDiagnostics } from "~/application-diagnostics/service/ApplicationDiagnostics";
import { toDiagnosticValueFn } from "~/application-diagnostics/fn/toDiagnosticValueFn";
import type { GameIncidentStorage } from "~/installed-game/service/GameIncidentStorage";
import { serializeGameConfigFn } from "~/game-config/fn/serializeGameConfigFn";
import { encodeSerakkiSaveFn } from "~/game-persistence/fn/encodeSerakkiSaveFn";
import type { GameIncidentSnapshotSchema } from "~/game-incident/schema/GameIncidentSnapshotSchema";

export namespace installGameDiagnosticsFx {
	export type Props = {
		readonly sessionId: string;
		readonly config: GameConfig;
		readonly restored: boolean;
		readonly runRendererEffectFn: <Value>(effect: Effect.Effect<Value, never, never>) => Value;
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

/** Host receives one terminal evidence bundle; the Worker client joins its archive write before retiring transport. */
export const installGameDiagnosticsFx = Effect.fn("installGameDiagnosticsFx")(function* (
	props: installGameDiagnosticsFx.Props,
) {
	const { sessionId, config, restored, runRendererEffectFn } = props;
	const diagnostics = yield* ApplicationDiagnostics;
	const clock = yield* Clock.Clock;
	const runPromiseFn = Effect.runPromiseWith(yield* Effect.context<never>());
	let ended = false;
	yield* diagnostics.writeDiagnosticRecordFx(
		{
			category: [
				"game",
				"session",
			],
			event: "session-started",
			level: "info",
			sessionId,
			data: {
				applicationVersion: SerakkiAppVersion,
				restored,
				startedAt: new Date(clock.currentTimeMillisUnsafe()).toISOString(),
				...match(props)
					.with(
						{
							directory: P._,
						},
						({ directory }) => ({
							packageId: directory.packageId,
							contentHash: directory.contentHash,
							serakki: directory.serakki,
							gameVersion: directory.version,
						}),
					)
					.with(
						{
							projectId: P._,
						},
						({ projectId, projectRevision }) => ({
							projectId,
							projectRevision,
						}),
					)
					.exhaustive(),
			},
		},
		{
			flush: true,
		},
	);
	return {
		sessionId,
		acceptFn: (evidence: GameWorkerProtocolSchema.DiagnosticCapture) =>
			runPromiseFn(
				Effect.gen(function* () {
					for (const record of evidence.records)
						yield* diagnostics.writeDiagnosticRecordFx(
							record,
							record.level === "fatal"
								? {
										flush: true,
									}
								: undefined,
						);
					yield* match(props)
						.with(
							{
								directory: P._,
							},
							({ directory, incidentStorage }) =>
								incidentStorage.writeFx({
									gameJson: JSON.stringify({
										config: serializeGameConfigFn(config),
										version: directory.version,
										serakki: directory.serakki,
										contentHash: directory.contentHash,
									} satisfies GameIncidentSnapshotSchema.Type),
									saveBytes: encodeSerakkiSaveFn({
										version: directory.version,
										checkpoint: evidence.checkpoint,
									}),
									text: evidence.text,
								}),
						)
						.with(
							{
								projectId: P._,
							},
							() => Effect.void,
						)
						.exhaustive();
				}).pipe(
					Effect.catchCause((cause) =>
						diagnostics.writeDiagnosticRecordFx(
							{
								category: [
									"game",
									"diagnostics",
								],
								event: "fatal-capture-failed",
								level: "error",
								sessionId,
								data: {
									cause: toDiagnosticValueFn(cause),
								},
							},
							{
								flush: true,
							},
						),
					),
				),
			),
		closeFx: (reason: "discarded" | "saved", lastPublishedSequence: number) =>
			Effect.sync(() => {
				if (ended) return;
				ended = true;
				runRendererEffectFn(
					diagnostics.writeDiagnosticRecordFx({
						category: [
							"game",
							"session",
						],
						event: "session-ended",
						level: "info",
						sessionId,
						data: {
							reason,
							lastPublishedSequence,
						},
					}),
				);
			}),
	};
});
