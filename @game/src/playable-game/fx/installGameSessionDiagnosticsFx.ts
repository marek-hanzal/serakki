import { Clock, Effect } from "effect";
import { SerakkiAppVersion } from "~/release/constant/SerakkiAppVersion";
import type { DiagnosticValueSchema } from "~/diagnostics/schema/DiagnosticValueSchema";
import { ApplicationDiagnostics } from "~/diagnostics/service/ApplicationDiagnostics";

export namespace installGameSessionDiagnosticsFx {
	export interface Props {
		readonly sessionId: string;
		readonly restored: boolean;
		/** Caller-owned session identity; the support log redacts sensitive keys, so callers omit them. */
		readonly data: Readonly<Record<string, DiagnosticValueSchema.Type>>;
	}
}

/** Brackets one Worker session in the application log with exactly one start and one end record. */
export const installGameSessionDiagnosticsFx = Effect.fn("installGameSessionDiagnosticsFx")(
	function* ({ sessionId, restored, data }: installGameSessionDiagnosticsFx.Props) {
		const diagnostics = yield* ApplicationDiagnostics;
		const clock = yield* Clock.Clock;
		let ended = false;
		yield* diagnostics.writeDiagnosticRecordFx({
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
				...data,
			},
		});
		return {
			closeFx: (reason: "discarded" | "saved", lastPublishedSequence: number) =>
				Effect.suspend(() => {
					if (ended) return Effect.void;
					ended = true;
					return diagnostics.writeDiagnosticRecordFx({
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
					});
				}),
		};
	},
);
