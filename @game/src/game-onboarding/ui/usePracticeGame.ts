import type { GameEngineResource } from "~/playable-game/type/GameEngineResource";
import type { GameConfig } from "~/game-config/type/GameConfig";
import { useEffect, useState } from "react";
import { Cause, Effect, Exit, Option } from "effect";
import { RendererRuntime } from "~/renderer/service/RendererRuntime";
import { createTutorialGameFx } from "~/game-onboarding/fx/createTutorialGameFx";
import type { TutorialPage } from "~/game-onboarding/type/TutorialPage";
import { readExactCauseFailureFn } from "~/effect-cause/fn/readExactCauseFailureFn";

export namespace usePracticeGame {
	export type State =
		| {
				readonly kind: "loading";
		  }
		| {
				readonly kind: "ready";
				readonly resource: GameEngineResource;
				readonly space: GameConfig.Space;
		  }
		| {
				readonly kind: "unavailable";
		  };
}

/**
 * Owns one scoped tutorial Game resource per example; unmount or a new example interrupts it.
 * An ordinary failure, such as a missing pack or bound Space, leaves only this example
 * unavailable; a defect still reaches the entry error boundary.
 */
export function usePracticeGame(example: TutorialPage.Example): usePracticeGame.State {
	const [result, setResultFn] = useState<
		| usePracticeGame.State
		| {
				readonly kind: "failed";
				readonly error: unknown;
		  }
	>({
		kind: "loading",
	});
	useEffect(() => {
		const controller = new AbortController();
		void RendererRuntime.runPromiseExit(
			Effect.scoped(
				Effect.gen(function* () {
					const { resource, space } = yield* createTutorialGameFx(example);
					if (controller.signal.aborted) return;
					setResultFn({
						kind: "ready",
						resource,
						space,
					});
					yield* Effect.never;
				}),
			),
			{
				signal: controller.signal,
			},
		).then((exit) => {
			if (Exit.isSuccess(exit)) return;
			if (controller.signal.aborted) {
				if (!Cause.hasInterruptsOnly(exit.cause))
					console.error("Tutorial failed to close.", exit.cause);
				return;
			}
			if (Option.isSome(readExactCauseFailureFn(exit.cause))) {
				console.error("Tutorial example is unavailable.", exit.cause);
				setResultFn({
					kind: "unavailable",
				});
			} else
				setResultFn({
					kind: "failed",
					error: exit.cause,
				});
		});
		return () => controller.abort();
	}, [
		example,
	]);
	if (result.kind === "failed") throw result.error;
	return result;
}
