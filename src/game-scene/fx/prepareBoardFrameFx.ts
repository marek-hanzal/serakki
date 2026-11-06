import { Effect } from "effect";
import type { MainActorStore } from "~/tile-rendering/service/MainActorStore";
import type { SceneApplication } from "~/tile-rendering/service/SceneApplication";
import { whenVisualReadyFx } from "~/tile-rendering/fx/whenVisualReadyFx";
import type { GameSceneFrame } from "~/game-scene/type/GameSceneFrame";
import { isMatching, P } from "ts-pattern";

/** Joins actual face generations and the first full frame, without waiting for recurring animation. */
export const prepareBoardFrameFx = Effect.fn("prepareBoardFrameFx")(function* ({
	application,
	actorStore,
	readFrameFn,
	isClosedFn,
}: {
	readonly application: SceneApplication;
	readonly actorStore: MainActorStore;
	readonly readFrameFn: () => GameSceneFrame;
	readonly isClosedFn: () => boolean;
}) {
	const runSyncFn = Effect.runSyncWith(yield* Effect.context<never>());
	while (true) {
		if (isClosedFn()) return;
		const frame = readFrameFn();
		const faces = Array.from(actorStore.actors, ([key, actor]) => {
			const visual = actor.pendingVisual ?? actor.currentVisual;
			return {
				key,
				actor,
				visual,
				generation: visual.textureGeneration,
			};
		});
		yield* Effect.forEach(
			faces,
			({ visual }) =>
				Effect.callback<void, Error>((resumeFn) => {
					if (visual.textureState === "failed" || visual.textureState === "destroyed") {
						resumeFn(Effect.fail(new Error("The Board artwork is unavailable.")));
						return;
					}
					const removeFn = runSyncFn(
						whenVisualReadyFx({
							visual,
							onReadyFn: () => resumeFn(Effect.void),
							// Retirement can replace a pending generation; the next pass reads its successor.
							onCancelFn: () => resumeFn(Effect.void),
						}),
					);
					return Effect.sync(removeFn);
				}),
			{
				concurrency: "unbounded",
				discard: true,
			},
		);
		const currentFn = () =>
			readFrameFn() === frame &&
			actorStore.actors.size === faces.length &&
			faces.every(
				({ key, actor, visual, generation }) =>
					actorStore.actors.get(key) === actor &&
					actor.pendingVisual === null &&
					actor.currentVisual === visual &&
					visual.textureState === "ready" &&
					visual.textureGeneration === generation,
			);
		if (isClosedFn()) return;
		if (!currentFn()) {
			yield* Effect.sleep(1);
			continue;
		}
		// Lighting updates dynamic texture dimensions and shader inputs before native precompilation.
		yield* application.frames.prepareFx;
		yield* application.prepareRenderingFx;
		if (isClosedFn()) return;
		if (!currentFn()) {
			yield* Effect.sleep(1);
			continue;
		}
		yield* application.frames.flushFx;
		// Three's current type omits its native device; narrow the actual SDK object, without a cast.
		// biome-ignore lint/plugin/review-if-heavy-block: Actor readiness, frame flush, and optional native GPU submission are separate preparation boundaries before the final ownership check.
		if (typeof GPUDevice !== "undefined") {
			const backend: unknown = application.renderer.backend;
			if (
				isMatching(
					{
						device: P.instanceOf(GPUDevice),
					},
					backend,
				)
			)
				yield* Effect.promise(() => backend.device.queue.onSubmittedWorkDone());
		}
		if (currentFn()) return;
		yield* Effect.sleep(1);
	}
});
