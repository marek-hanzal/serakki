import { Cause, Deferred, Effect, Exit, Scope, Stream } from "effect";
import { CommittedTransitionsFx } from "~/game-runtime/context/CommittedTransitionsFx";
import type { CommittedTransitionSchema } from "~/game-runtime/schema/CommittedTransitionSchema";
export namespace createGameSessionTransitionSubscriptionsFx {
	export interface Cleanup {
		readonly close: Effect.Effect<void, never, never>;
	}
}

const invokeListenerFx = (
	listenerFn: (transition: CommittedTransitionSchema.Type) => void | PromiseLike<void>,
	transition: CommittedTransitionSchema.Type,
) =>
	Effect.sync(() => listenerFn(transition)).pipe(
		Effect.flatMap((result) =>
			result === undefined
				? Effect.void
				: Effect.tryPromise({
						try: () => Promise.resolve(result),
						catch: (cause) => cause,
					}),
		),
	);

const isSubscriptionClosureFn = (cause: Cause.Cause<unknown>) =>
	cause.reasons.length > 0 &&
	cause.reasons.every(
		(reason) =>
			Cause.isInterruptReason(reason) ||
			(Cause.isFailReason(reason) && Cause.isDone(reason.error)),
	);

/**
 * Opens listener-specific replaying committed-transition streams. Scope closure
 * interrupts the owned delivery fiber and releases its PubSub subscription.
 */
export const createGameSessionTransitionSubscriptionsFx = Effect.fn(
	"createGameSessionTransitionSubscriptionsFx",
)(function* (onFatalErrorFn: (cause: unknown) => void) {
	const committedTransitions = yield* CommittedTransitionsFx;
	const sessionScope = yield* Effect.scope;

	return Effect.fn("subscribeGameSessionTransitionsFx")(function* (
		listenerFn: (transition: CommittedTransitionSchema.Type) => void | PromiseLike<void>,
	) {
		const listenerScope = yield* Scope.fork(sessionScope, "sequential");
		const replaySeen = yield* Deferred.make<void>();
		yield* Effect.forkIn(
			committedTransitions.changes.pipe(
				Stream.tap(() => Deferred.succeed(replaySeen, undefined)),
				Stream.runForEach((transition) => invokeListenerFx(listenerFn, transition)),
				Effect.onError((cause) =>
					isSubscriptionClosureFn(cause)
						? Effect.void
						: Effect.sync(() => onFatalErrorFn(cause)),
				),
			),
			listenerScope,
			{
				startImmediately: true,
			},
		);
		// Do not return registration until the replay has linearized this listener.
		yield* Deferred.await(replaySeen);

		return {
			close: Scope.close(listenerScope, Exit.void),
		} satisfies createGameSessionTransitionSubscriptionsFx.Cleanup;
	});
});
