// @vitest-environment jsdom
import { Effect } from "effect";
import { describe, expect, it, vi } from "vitest";
import { createPresentationRuntimeFx } from "~/game-scene/fx/createPresentationRuntimeFx";
import { createActorAnimatorFx } from "~/tile-rendering/fx/createActorAnimatorFx";
import { runVisualReadinessFx } from "~/tile-rendering/fx/runVisualReadinessFx";
import { ActorAnimator } from "~/tile-rendering/service/ActorAnimator";
import { AnimationDriver } from "~/tile-rendering/service/AnimationDriver";
import { DemandFrameLoop } from "~/tile-rendering/service/DemandFrameLoop";
import type { ActorVisual } from "~/tile-rendering/type/ActorVisual";
import type { TileActor } from "~/tile-rendering/type/TileActor";
import {
	createDragActor,
	createItem,
} from "~test/tile-interaction/fx/MainDragController.test/actors";

const ActorIds = {
	loading: 10058,
	canceled: 10059,
};

const harness = () => {
	const tweens: Array<{
		completeFn: () => void;
		readonly stopped: ReturnType<typeof vi.fn>;
		updateFn: (progress: number) => void;
	}> = [];
	const frames = {
		invalidateFx: Effect.void,
		prepareFx: Effect.void,
		flushFx: Effect.void,
		addBeforeRenderListenerFx: () => Effect.succeed(() => {}),
		scheduleFx: () => Effect.succeed(() => {}),
		scheduleAfterRenderFx: () => Effect.succeed(() => {}),
		closeFx: Effect.void,
		reportCriticalFailureFn: vi.fn(),
	} satisfies DemandFrameLoop;
	const animationDriver = {
		createSpringFx: () =>
			Effect.succeed({
				closeFx: Effect.void,
				setTargetFx: () => Effect.void,
			}),
		startTweenFx: (props: Parameters<AnimationDriver["startTweenFx"]>[0]) =>
			Effect.sync(() => {
				let active = true;
				const stopped = vi.fn(() => {
					active = false;
				});
				tweens.push({
					completeFn: () => {
						if (!active) return;
						active = false;
						props.onCompleteFn?.();
					},
					stopped,
					updateFn: (progress) => {
						if (active) props.onUpdateFn(progress);
					},
				});
				return {
					stopFx: Effect.sync(stopped),
				};
			}),
		closeFx: Effect.void,
	} satisfies AnimationDriver;
	const animator = Effect.runSync(
		createActorAnimatorFx().pipe(
			Effect.provideService(AnimationDriver, animationDriver),
			Effect.provideService(DemandFrameLoop, frames),
		),
	);
	const presentation = Effect.runSync(
		createPresentationRuntimeFx().pipe(Effect.provideService(ActorAnimator, animator)),
	);
	const createActor = (id: number, ready = true): TileActor => {
		const actor = createDragActor(createItem(id, 0));
		actor.container.position.set(0, 0, 0);
		actor.size = 100;
		actor.currentVisual.textureState = ready ? "ready" : "loading";
		return actor;
	};
	return {
		createActor,
		presentation,
		tweens,
	};
};

describe("scene presentation requests", () => {
	it("rebinds pending pop readiness to the current visual and admits hits after both channels settle", () => {
		const scene = harness();
		const actor = scene.createActor(ActorIds.loading, false);
		const original = actor.currentVisual;
		Effect.runSync(
			scene.presentation.appearFx({
				actor,
			}),
		);
		expect(actor.interactive).toBe(false);
		expect(scene.tweens).toHaveLength(0);
		expect(Effect.runSync(scene.presentation.isSettledFx)).toBe(false);

		const replacement = {
			...original,
			readyListeners: new Set(),
			textureState: "loading",
			advancedMapsPending: false,
		} satisfies ActorVisual;
		actor.pendingVisual = replacement;
		Effect.runSync(
			runVisualReadinessFx({
				kind: "complete",
				generation: 0,
				visual: original,
			}),
		);
		expect(scene.tweens).toHaveLength(0);
		expect(Effect.runSync(scene.presentation.isSettledFx)).toBe(false);
		actor.currentVisual = replacement;
		actor.pendingVisual = null;
		Effect.runSync(
			runVisualReadinessFx({
				kind: "complete",
				generation: 0,
				visual: replacement,
			}),
		);
		expect(scene.tweens).toHaveLength(2);
		scene.tweens[0]?.completeFn();
		expect(actor.interactive).toBe(false);
		expect(Effect.runSync(scene.presentation.isSettledFx)).toBe(false);
		scene.tweens[1]?.completeFn();
		expect(actor.interactive).toBe(true);
		expect(Effect.runSync(scene.presentation.isSettledFx)).toBe(true);
	});
	it("detaches superseded and canceled appearances before late artwork readiness", () => {
		const scene = harness();
		const actor = scene.createActor(ActorIds.canceled, false);
		const visual = actor.currentVisual;
		const appearFx = scene.presentation.appearFx({
			actor,
		});
		Effect.runSync(appearFx);
		expect(visual.readyListeners.size).toBe(1);
		const firstListener = visual.readyListeners.values().next().value;
		Effect.runSync(appearFx);
		expect(visual.readyListeners.size).toBe(1);
		expect(visual.readyListeners.values().next().value).not.toBe(firstListener);
		Effect.runSync(scene.presentation.cancelActorFx(actor));
		expect(visual.readyListeners.size).toBe(0);
		Effect.runSync(
			runVisualReadinessFx({
				kind: "complete",
				generation: 0,
				visual,
			}),
		);
		expect(scene.tweens).toHaveLength(0);
		expect(actor.interactive).toBe(true);
		expect(actor.opacity).toBe(1);
		expect(actor.lifecycleLayer.scale.x).toBe(1);
	});
});
