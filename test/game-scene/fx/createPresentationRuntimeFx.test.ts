import { destroyActorVisualFx } from "~/tile-rendering/fx/destroyActorVisualFx";
import { destroyTileActorFx } from "~/tile-rendering/fx/destroyTileActorFx";
import { ActorAnimator } from "~/tile-rendering/service/ActorAnimator";
// @vitest-environment jsdom

import { Effect } from "effect";
import { Group } from "three/webgpu";
import { describe, expect, it, vi } from "vitest";

import { createPresentationRuntimeFx } from "~/game-scene/fx/createPresentationRuntimeFx";
import { createActorAnimatorFx } from "~/tile-rendering/fx/createActorAnimatorFx";
import { runVisualReadinessFx } from "~/tile-rendering/fx/runVisualReadinessFx";
import { AnimationDriver } from "~/tile-rendering/service/AnimationDriver";
import { DemandFrameLoop } from "~/tile-rendering/service/DemandFrameLoop";
import type { ActorVisual } from "~/tile-rendering/type/ActorVisual";
import type { TileActor } from "~/tile-rendering/type/TileActor";
import {
	createDragActor,
	createItem,
} from "~test/tile-interaction/fx/MainDragController.test/actors";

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
	const createActor = (id: string, ready = true): TileActor => {
		const actor = createDragActor(createItem(id, 0));
		actor.container.position.set(0, 0, 0);
		actor.size = 100;
		actor.currentVisual.textureState = ready ? "ready" : "loading";
		return actor;
	};
	return {
		animator,
		createActor,
		presentation,
		tweens,
	};
};

describe("scene presentation requests", () => {
	it("rebinds pending pop readiness to the current visual and admits hits after both channels settle", () => {
		const scene = harness();
		const actor = scene.createActor("runtime:loading", false);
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

	it("retargets artwork from the live blend and settles it on scene cancellation", () => {
		const scene = harness();
		const actor = scene.createActor("runtime:interaction");
		const first = actor.currentVisual;
		const replaceFn = () => {
			const incoming = {
				...first,
				container: new Group(),
			} satisfies ActorVisual;
			incoming.opacity = 0;
			actor.visuals.add(incoming);
			actor.currentVisual = incoming;
			const outgoing = [
				...actor.visuals,
			].filter((visual) => visual !== incoming);
			const completed = vi.fn(() => {
				for (const visual of outgoing) {
					actor.visuals.delete(visual);
					Effect.runSync(destroyActorVisualFx(visual));
				}
				incoming.opacity = 1;
			});
			Effect.runSync(
				scene.presentation.crossfadeArtworkFx({
					actor,
					onCompleteFn: completed,
				}),
			);
			return {
				incoming,
				completed,
			};
		};
		const second = replaceFn();
		scene.tweens[0]?.updateFn(0.4);
		const third = replaceFn();
		expect(scene.tweens[0]?.stopped).toHaveBeenCalledOnce();
		scene.tweens[0]?.completeFn();
		expect(second.completed).not.toHaveBeenCalled();
		scene.tweens[1]?.updateFn(0.5);
		const pending = {
			...first,
			container: new Group(),
		} satisfies ActorVisual;
		actor.pendingVisual = pending;
		actor.visuals.add(pending);
		Effect.runSync(scene.presentation.cancelAllFx);
		expect(third.completed).toHaveBeenCalledOnce();
		expect(first.closed).toBe(true);
		expect(second.incoming.closed).toBe(true);
		expect(third.incoming.opacity).toBe(1);
		expect(actor.visuals.has(pending)).toBe(true);
		expect(pending.closed).toBe(false);
		scene.tweens[1]?.completeFn();
		expect(third.completed).toHaveBeenCalledOnce();
	});

	it("detaches superseded and canceled appearances before late artwork readiness", () => {
		const scene = harness();
		const actor = scene.createActor("runtime:canceled", false);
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

	it("retires an outgoing actor during lifecycle takeover and leaves its replacement usable", () => {
		const scene = harness();
		const actor = scene.createActor("runtime:autofill");
		const outgoing = scene.createActor("runtime:outgoing");
		const completed = vi.fn(() => Effect.runSync(destroyTileActorFx(outgoing)));
		Effect.runSync(
			scene.presentation.crossfadeFx({
				incoming: actor,
				outgoing,
				onCompleteFn: completed,
			}),
		);
		scene.tweens[0]?.updateFn(0.4);
		scene.tweens[1]?.updateFn(0.4);
		Effect.runSync(
			scene.presentation.disappearFx({
				actor: outgoing,
			}),
		);
		expect(outgoing.closed).toBe(true);
		expect(Effect.runSync(scene.presentation.isSettledFx)).toBe(true);
		const target = {
			x: 100,
			y: 0,
			size: 100,
		};
		Effect.runSync(
			scene.presentation.travelFx({
				actor,
				target,
				readTargetFn: () => target,
			}),
		);
		expect(actor.opacity).toBe(1);
		expect(actor.lifecycleLayer.scale.x).toBe(1);
		scene.tweens[2]?.updateFn(0.5);
		expect(actor.container.position.x).toBe(50);
		scene.tweens[0]?.completeFn();
		scene.tweens[1]?.completeFn();
		expect(completed).toHaveBeenCalledOnce();
	});

	it("lifts from the captured origin and lands on the retargeted cell at ground height", () => {
		const scene = harness();
		const actor = scene.createActor("runtime:origin-output", false);
		let target = {
			x: 120,
			y: 50,
			size: 100,
		};
		const completed = vi.fn();
		Effect.runSync(
			scene.presentation.arriveFromFx({
				actor,
				origin: {
					x: 20,
					y: 50,
					size: 80,
				},
				readTargetFn: () => target,
				target,
				onCompleteFn: completed,
			}),
		);
		expect(actor.container.position).toMatchObject({
			x: 20,
			y: 50,
		});
		expect(scene.tweens).toHaveLength(0);
		Effect.runSync(
			runVisualReadinessFx({
				kind: "complete",
				generation: 0,
				visual: actor.currentVisual,
			}),
		);
		expect(scene.tweens).toHaveLength(3);
		scene.tweens[0]?.updateFn(0.5);
		scene.tweens[1]?.updateFn(0.5);
		scene.tweens[2]?.updateFn(0.5);
		expect(actor.container.position.z).toBeGreaterThan(0);
		const airborne = actor.container.position.clone();
		scene.tweens[0]?.updateFn(1);
		scene.tweens[1]?.updateFn(1);
		scene.tweens[0]?.completeFn();
		scene.tweens[1]?.completeFn();
		expect(scene.tweens).toHaveLength(3);
		target = {
			x: 140,
			y: 50,
			size: 100,
		};
		scene.tweens[2]?.updateFn(0.5);
		expect(actor.container.position).toEqual(airborne);
		scene.tweens[2]?.updateFn(1);
		scene.tweens[2]?.completeFn();
		expect(actor.container.position).toMatchObject({
			x: 140,
			y: 50,
			z: 0,
		});
		expect(scene.tweens).toHaveLength(4);
		expect(actor.interactive).toBe(false);
		scene.tweens[3]?.updateFn(1);
		scene.tweens[3]?.completeFn();
		scene.tweens[4]?.updateFn(1);
		scene.tweens[4]?.completeFn();
		expect(actor.lifecycleLayer.scale.x).toBe(1);
		expect(actor.interactive).toBe(true);
		expect(completed).toHaveBeenCalledOnce();
	});

	it.each([
		false,
		true,
	])("hands airborne height to a successor pose after explicit release %s", (release) => {
		const scene = harness();
		const actor = scene.createActor("runtime:cancelled-output");
		const completed = vi.fn();
		Effect.runSync(
			scene.presentation.arriveFromFx({
				actor,
				origin: {
					x: 0,
					y: 0,
					size: 100,
				},
				readTargetFn: () => ({
					x: 100,
					y: 0,
					size: 100,
				}),
				target: {
					x: 100,
					y: 0,
					size: 100,
				},
				onCompleteFn: completed,
			}),
		);
		for (const tween of scene.tweens.slice(0, 2)) tween.completeFn();
		scene.tweens[2]?.updateFn(0.5);
		const airborne = actor.container.position.clone();
		expect(airborne.z).toBeGreaterThan(0);
		const target = {
			x: 140,
			y: 30,
			size: 100,
		};
		const travelCompleted = vi.fn();
		if (release) {
			Effect.runSync(scene.presentation.cancelActorFx(actor, true));
			expect(actor.container.position).toEqual(airborne);
		}
		Effect.runSync(
			scene.presentation.travelFx({
				actor,
				target,
				readTargetFn: () => target,
				onCompleteFn: travelCompleted,
			}),
		);
		expect(actor.container.position).toEqual(airborne);
		scene.tweens[3]?.updateFn(0.5);
		expect(actor.container.position.z).toBeCloseTo(airborne.z / 2);
		Effect.runSync(scene.presentation.cancelActorFx(actor));
		expect(actor.container.position.z).toBe(0);
		scene.tweens[2]?.completeFn();
		scene.tweens[3]?.completeFn();
		expect(scene.tweens).toHaveLength(4);
		expect(completed).not.toHaveBeenCalled();
		expect(travelCompleted).not.toHaveBeenCalled();
	});
});
