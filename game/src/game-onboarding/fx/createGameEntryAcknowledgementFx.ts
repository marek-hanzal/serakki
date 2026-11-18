import { Effect, Fiber } from "effect";

import type { GameWorkerClient } from "~/game-worker/type/GameWorkerClient";
import type { GameOnboardingPreferences } from "~/game-onboarding/service/GameOnboardingPreferences";
import { requestGameWorkerFx } from "~/game-worker/fx/requestGameWorkerFx";

/** Installed lifecycle joins this exact accepted workflow before closing its Worker or save host. */
export const createGameEntryAcknowledgementFx = Effect.fn("createGameEntryAcknowledgementFx")(
	function* ({
		game,
		preferences,
	}: {
		readonly game: Pick<GameWorkerClient, "requestFn" | "getStatusFn">;
		readonly preferences: GameOnboardingPreferences;
	}) {
		const runForkFn = Effect.runForkWith(yield* Effect.context<never>());
		let retired = false;
		let accepted: Fiber.Fiber<boolean, unknown> | undefined;
		return {
			acknowledgeFx: Effect.suspend(() => {
				if (retired) return Effect.succeed(false);
				if (accepted === undefined) {
					const writeRevision = preferences.readWriteRevisionFn();
					accepted = runForkFn(
						Effect.gen(function* () {
							const result = yield* requestGameWorkerFx({
								game,
								request: {
									op: "game.acknowledgeEntry",
									payload: {},
								},
							});
							if (!result.changed) return false;
							yield* preferences
								.acknowledgeIfUnchangedFx(writeRevision)
								.pipe(
									Effect.catchCause((cause) =>
										Effect.logWarning(
											"Game entry preference acknowledgement failed.",
											cause,
										),
									),
								);
							if (game.getStatusFn().persistence.enabled)
								yield* requestGameWorkerFx({
									game,
									request: {
										op: "save.flush",
										payload: {},
									},
								});
							return true;
						}).pipe(Effect.uninterruptible),
					);
				}
				return Fiber.join(accepted);
			}),
			retireFx: Effect.suspend(() => {
				retired = true;
				return accepted === undefined
					? Effect.void
					: Fiber.join(accepted).pipe(Effect.asVoid);
			}).pipe(Effect.uninterruptible),
		};
	},
);
