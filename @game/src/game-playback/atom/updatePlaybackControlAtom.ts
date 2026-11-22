import { Cause, Effect, Fiber, Option } from "effect";
import * as Atom from "effect/reactivity/Atom";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import { match } from "ts-pattern";

import type { PlayableGame } from "~/playable-game/type/PlayableGame";
import { makeExactGameAtomFamilyFx } from "~/game-presentation/fx/makeExactGameAtomFamilyFx";
import { readExactCauseFailureFn } from "~/effect-cause/fn/readExactCauseFailureFn";
import { requestGameWorkerFx } from "~/game-worker/fx/requestGameWorkerFx";
import { GameplaySpeedUpMultiplier } from "~/simulation-time/constant/GameplaySpeedUpMultiplier";

export namespace updatePlaybackControlAtom {
	export type Command =
		| {
				readonly action: "speed-up-gameplay";
				readonly enabled: boolean;
		  }
		| {
				readonly action: "control";
				readonly runFx: Effect.Effect<void, unknown, never>;
		  };

	export type State =
		| {
				readonly kind: "idle";
		  }
		| {
				readonly kind: "pending";
		  }
		| {
				readonly kind: "error";
				readonly error: unknown;
		  };
}

/**
 * Owns synchronous admission, execution and settlement of one exact Game's playback controls:
 * one control Effect or Speed up change runs at a time. Callers own their availability policy.
 * Leaving the surface retires its result; accepted Worker mutations retain settlement.
 * The registry remains the sole pending/result truth.
 */
export const updatePlaybackControlAtom = Effect.runSync(
	makeExactGameAtomFamilyFx((game: PlayableGame) => {
		const requestAtom = Atom.make<
			| {
					readonly command: updatePlaybackControlAtom.Command;
			  }
			| undefined
		>(undefined).pipe(Atom.setIdleTTL(0));
		const runnerAtom = Atom.make((get) => {
			const request = get(requestAtom);
			if (request === undefined) return Effect.never;
			return Effect.gen(function* () {
				const commandFx = match(request.command)
					.with(
						{
							action: "speed-up-gameplay",
						},
						({ enabled }) =>
							requestGameWorkerFx({
								game,
								request: {
									op: "playback.setSpeed",
									payload: {
										speedMultiplier: enabled ? GameplaySpeedUpMultiplier : 1,
									},
								},
							}).pipe(Effect.uninterruptible),
					)
					.with(
						{
							action: "control",
						},
						({ runFx }) => runFx,
					)
					.exhaustive();
				// Retain the admitted surface through this turn so same-tick Back cannot
				// overtake a synchronously completed Game mutation.
				return yield* commandFx.pipe(Effect.andThen(Effect.yieldNow));
			}).pipe(
				Effect.tapCause((cause) =>
					Effect.sync(() => {
						if (
							!Cause.hasInterruptsOnly(cause) &&
							Option.isNone(readExactCauseFailureFn(cause))
						)
							game.failStopFn("presentation", cause);
					}),
				),
				// Atom flushes its producer synchronously; the child preserves the command's host yield.
				Effect.forkChild({
					startImmediately: true,
				}),
				Effect.flatMap(Fiber.join),
			);
		}).pipe(Atom.setIdleTTL(0));

		return Atom.writable(
			(get): updatePlaybackControlAtom.State => {
				const request = get(requestAtom);
				if (request === undefined)
					return {
						kind: "idle",
					};
				const result = get(runnerAtom);
				const unresolved = AsyncResult.isInitial(result) || result.waiting;
				const interrupted =
					AsyncResult.isFailure(result) && Cause.hasInterruptsOnly(result.cause);
				if (unresolved || interrupted)
					return {
						kind: "pending",
					};
				if (AsyncResult.isFailure(result)) {
					const failure = readExactCauseFailureFn(result.cause);
					if (Option.isNone(failure)) throw result.cause;
					return {
						kind: "error",
						error: failure.value,
					};
				}
				return {
					kind: "idle",
				};
			},
			(context, command: updatePlaybackControlAtom.Command) => {
				if (context.get(requestAtom) !== undefined) {
					const result = context.get(runnerAtom);
					if (AsyncResult.isInitial(result) || result.waiting) return;
					if (
						AsyncResult.isFailure(result) &&
						Option.isNone(readExactCauseFailureFn(result.cause))
					)
						return;
				}
				context.set(requestAtom, {
					command,
				});
			},
		).pipe(Atom.setIdleTTL(0));
	}),
);
