import { getGlobalStartContext } from "@tanstack/react-start";
import { Cause, Duration, Effect, Exit, Logger, References } from "effect";

const readRequestIdFn = (context: unknown): string | undefined =>
	typeof context === "object" &&
	context !== null &&
	"cloudRequestId" in context &&
	typeof context.cloudRequestId === "string"
		? context.cloudRequestId
		: undefined;

/** Timing observes settlement, including interruption, without serializing operation values or failures. */
export const measureCloudOperationFx = <A, E, R>(
	operation: string,
	self: Effect.Effect<A, E, R>,
	metadata: measureCloudOperationFx.Metadata = {},
): Effect.Effect<A, E, R> =>
	Effect.uninterruptibleMask((restoreFn) =>
		Effect.gen(function* () {
			// Start carries the opaque ID across the separate Effect roots used by middleware and handlers.
			const requestId =
				metadata.requestId ??
				(yield* Effect.try(() => readRequestIdFn(getGlobalStartContext())).pipe(
					Effect.orElseSucceed(() => undefined),
				));
			const [duration, exit] = yield* Effect.timed(Effect.exit(restoreFn(self)));
			const status =
				Exit.isSuccess(exit) && exit.value instanceof Response
					? exit.value.status
					: undefined;
			let outcome = "success";
			if (Exit.isFailure(exit))
				outcome = Cause.hasInterruptsOnly(exit.cause) ? "interrupted" : "failure";
			yield* Effect.logInfo({
				event: "cloud.operation",
				operation,
				elapsedMs: Duration.toMillis(duration),
				outcome,
				requestId,
				environment: metadata.environment,
				authProvider: metadata.authProvider,
				method: metadata.method,
				route: metadata.route,
				status,
			}).pipe(
				Effect.provide(
					Logger.layer([
						Logger.consoleJson,
					]),
				),
				Effect.provideService(References.CurrentLogAnnotations, {}),
				Effect.provideService(References.CurrentLogSpans, []),
				// Telemetry is best effort and must never replace the original operation's Exit.
				Effect.catchCause(() => Effect.void),
			);
			return yield* exit;
		}),
	);

export namespace measureCloudOperationFx {
	export interface Metadata {
		readonly requestId?: string;
		readonly environment?: string;
		readonly authProvider?: "managed" | "self-hosted";
		readonly method?: string;
		readonly route?: string;
	}
}
