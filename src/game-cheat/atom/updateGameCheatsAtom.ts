import { Cause, Effect, Fiber, Option } from "effect";
import * as Atom from "effect/reactivity/Atom";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import { match } from "ts-pattern";

import type { PlayableGame } from "~/playable-game/type/PlayableGame";
import { makeExactGameAtomFamilyFx } from "~/game-presentation/fx/makeExactGameAtomFamilyFx";
import { readExactCauseFailureFn } from "~/application-diagnostics/fn/readExactCauseFailureFn";
import { requestGameWorkerFx } from "~/game-worker/fx/requestGameWorkerFx";
import { CheatAvailabilityAtom } from "~/application-settings/atom/CheatAvailabilityAtom";

type UpdateGameCheatsAction = "cheat-mode" | "speed-up-gameplay" | "control";

export namespace updateGameCheatsAtom {
	export type Command =
		| {
				readonly action: "cheat-mode";
				readonly enabled: boolean;
		  }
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
				readonly action: UpdateGameCheatsAction;
		  }
		| {
				readonly kind: "error";
				readonly action: UpdateGameCheatsAction;
				readonly error: unknown;
		  }
		| {
				readonly kind: "saved";
				readonly action: Exclude<UpdateGameCheatsAction, "control">;
		  };
}

/**
 * Owns synchronous admission, execution and settlement for one exact Game's Cheat surface.
 * Leaving the surface retires its result; accepted Worker mutations retain settlement.
 * The registry remains the sole pending/result truth.
 */
export const updateGameCheatsAtom = Effect.runSync(
	makeExactGameAtomFamilyFx((game: PlayableGame) => {
		const requestAtom = Atom.make<
			| {
					readonly command: updateGameCheatsAtom.Command;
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
							action: "cheat-mode",
						},
						({ enabled }) =>
							requestGameWorkerFx({
								game,
								request: {
									op: "cheat.setEnabled",
									payload: {
										enabled,
									},
								},
							}).pipe(Effect.uninterruptible),
					)
					.with(
						{
							action: "speed-up-gameplay",
						},
						({ enabled }) =>
							requestGameWorkerFx({
								game,
								request: {
									op: "cheat.setSpeedUp",
									payload: {
										enabled,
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
			(get): updateGameCheatsAtom.State => {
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
						action: request.command.action,
					};
				if (AsyncResult.isFailure(result)) {
					const failure = readExactCauseFailureFn(result.cause);
					if (Option.isNone(failure)) throw result.cause;
					return {
						kind: "error",
						action: request.command.action,
						error: failure.value,
					};
				}
				return request.command.action === "control"
					? {
							kind: "idle",
						}
					: {
							kind: "saved",
							action: request.command.action,
						};
			},
			(context, command: updateGameCheatsAtom.Command) => {
				// Studio control commands do not require player Cheat availability; mutations do.
				if (command.action !== "control" && !context.get(CheatAvailabilityAtom)) return;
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
