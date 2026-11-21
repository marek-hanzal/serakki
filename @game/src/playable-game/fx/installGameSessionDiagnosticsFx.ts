import { Clock, Effect } from "effect";
import { match, P } from "ts-pattern";
import { SerakkiAppVersion } from "~/application-version/constant/SerakkiAppVersion";
import type { GameDirectoryDescriptor } from "~/game-catalog/type/GameDirectoryDescriptor";
import { ApplicationDiagnostics } from "~/application-diagnostics/service/ApplicationDiagnostics";

export namespace installGameSessionDiagnosticsFx {
	export type Props = {
		readonly sessionId: string;
		readonly restored: boolean;
		readonly runRendererEffectFn: <Value>(effect: Effect.Effect<Value, never, never>) => Value;
	} & (
		| {
				readonly directory: GameDirectoryDescriptor;
		  }
		| {
				readonly projectId: string;
				readonly projectRevision: number;
		  }
	);
}

/** Brackets one Worker session in the application log with exactly one start and one end record. */
export const installGameSessionDiagnosticsFx = Effect.fn("installGameSessionDiagnosticsFx")(
	function* (props: installGameSessionDiagnosticsFx.Props) {
		const { sessionId, restored, runRendererEffectFn } = props;
		const diagnostics = yield* ApplicationDiagnostics;
		const clock = yield* Clock.Clock;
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
	},
);
