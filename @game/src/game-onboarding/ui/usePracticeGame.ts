import type { GameEngineResource } from "~/playable-game/type/GameEngineResource";
import { useEffect, useState } from "react";
import { Cause, Effect, Exit } from "effect";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { createTutorialGameFx } from "~/game-onboarding/fx/createTutorialGameFx";
import type { TutorialSpaceUid } from "~/game-onboarding/type/TutorialSpaceUid";

/** Owns one scoped tutorial Game resource per space; unmount or a new space interrupts it. */
export function usePracticeGame(spaceUid: TutorialSpaceUid) {
	const [result, setResultFn] = useState<
		| {
				readonly kind: "loading";
		  }
		| {
				readonly kind: "ready";
				readonly resource: GameEngineResource;
		  }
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
					const resource = yield* createTutorialGameFx(spaceUid);
					if (controller.signal.aborted) return;
					setResultFn({
						kind: "ready",
						resource,
					});
					yield* Effect.never;
				}),
			),
			{
				signal: controller.signal,
			},
		).then((exit) => {
			if (Exit.isFailure(exit) && !controller.signal.aborted)
				setResultFn({
					kind: "failed",
					error: exit.cause,
				});
			else if (Exit.isFailure(exit) && !Cause.hasInterruptsOnly(exit.cause))
				console.error("Tutorial failed to close.", exit.cause);
		});
		return () => controller.abort();
	}, [
		spaceUid,
	]);
	if (result.kind === "failed") throw result.error;
	return result.kind === "ready" ? result.resource : undefined;
}
