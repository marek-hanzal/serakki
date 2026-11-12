import { Effect } from "effect";
import {
	Group,
	Mesh,
	OrthographicCamera,
	Quaternion,
	RenderTarget,
	type Scene,
} from "three/webgpu";
import { describe, expect, it, vi } from "vitest";
import { createDragOriginGhostsFx } from "~/tile-interaction/fx/createDragOriginGhostsFx";
import type { MainInteractionSurface } from "~/tile-interaction/type/MainInteractionSurface";
import { AnimationDriver } from "~/tile-rendering/service/AnimationDriver";
import type { SceneApplication } from "~/tile-rendering/service/SceneApplication";
import { createDragActor, item } from "~test/tile-interaction/fx/MainDragController.test/actors";

const createFixtureFn = (captureFn: (scene: Scene) => void = () => {}) => {
	const actor = createDragActor(item),
		layer = new Group();
	layer.add(actor.container);
	const render = vi.fn(captureFn),
		stop = vi.fn();
	const previousTarget = new RenderTarget(1, 1);
	let target: RenderTarget | null = previousTarget;
	const renderer = {
		render,
		autoClear: false,
		getRenderTarget: () => target,
		setRenderTarget: (next: RenderTarget | null) => {
			target = next;
		},
	};
	const beforeRenderListeners = new Set<() => void>();
	const tweens: Array<Parameters<AnimationDriver["startTweenFx"]>[0]> = [];
	const driver: AnimationDriver = {
		closeFx: Effect.void,
		createSpringFx: () => Effect.die("Unexpected spring."),
		startTweenFx: (tween) =>
			Effect.sync(() => {
				tweens.push(tween);
				return {
					stopFx: Effect.sync(stop),
				};
			}),
	};
	const surface: MainInteractionSurface = {
		readHitActorFx: () => Effect.succeed(null),
		readActorPoseFx: () =>
			Effect.succeed({
				layer,
				size: actor.size,
				x: 40,
				y: 80,
			}),
		readTargetFactsFx: () => Effect.die("Unexpected target read."),
		renderDropFeedbackFx: () => Effect.void,
		renderHoverFeedbackFx: () => Effect.void,
		transientActorLayer: new Group(),
	};
	const ghosts = Effect.runSync(
		createDragOriginGhostsFx({
			application: {
				renderer,
				camera: new OrthographicCamera(),
				billboardQuaternion: new Quaternion(),
				screen: {
					width: 800,
					height: 600,
				},
				view: {
					x: 0,
					y: 0,
					scale: 1,
				},
				projectFn: ({ x, y }: { x: number; y: number }) => ({
					x,
					y,
				}),
				unprojectFn: ({ x, y }: { x: number; y: number }) => ({
					x,
					y,
				}),
				frames: {
					addBeforeRenderListenerFx: (listenerFn: () => void) =>
						Effect.sync(() => {
							beforeRenderListeners.add(listenerFn);
							return () => beforeRenderListeners.delete(listenerFn);
						}),
				},
				// biome-ignore lint/nursery/noUnsafeTypeAssertion: The ghost proof exercises native cloning, retained targets and frame ownership while replacing only GPU submission.
			} as unknown as SceneApplication,
			surface,
		}).pipe(Effect.provideService(AnimationDriver, driver)),
	);
	return {
		actor,
		layer,
		render,
		renderer,
		previousTarget,
		stop,
		beforeRenderListeners,
		tweens,
		ghosts,
	};
};
const readGhostFn = (layer: Group, actor: Group) => layer.children.find((child) => child !== actor);

describe("drag origin ghosts", () => {
	it("retires old Board capture and callbacks while remaining reusable for the next Board", () => {
		const { actor, layer, render, stop, beforeRenderListeners, tweens, ghosts } =
			createFixtureFn();
		Effect.runSync(ghosts.beginFx(actor));
		Effect.runSync(ghosts.settleFx(actor));
		const outgoing = readGhostFn(layer, actor.container);
		Effect.runSync(ghosts.clearFx);
		expect(outgoing?.parent).toBeNull();
		expect(beforeRenderListeners.size).toBe(0);
		Effect.runSync(ghosts.beginFx(actor));
		const incoming = readGhostFn(layer, actor.container);
		tweens[1]?.onCompleteFn?.();
		expect(incoming?.parent).toBe(layer);
		const queuedFn = [
			...beforeRenderListeners,
		][0];
		stop.mockImplementationOnce(() => {
			throw new Error("Ghost control retirement failed");
		});
		expect(() => Effect.runSync(ghosts.closeFx)).toThrow("Ghost control retirement failed");
		expect(beforeRenderListeners.size).toBe(0);
		expect(incoming?.parent).toBeNull();
		const calls = render.mock.calls.length;
		queuedFn?.();
		expect(render).toHaveBeenCalledTimes(calls);
	});
	it("keeps a live non-interactive mirror below actors until settlement completes", () => {
		const { actor, layer, render, beforeRenderListeners, tweens, ghosts } = createFixtureFn();
		actor.currentVisual.opticalOcclusion.visible = true;
		Effect.runSync(ghosts.beginFx(actor));
		const ghost = readGhostFn(layer, actor.container);
		expect(beforeRenderListeners).toHaveLength(1);
		for (const listenerFn of beforeRenderListeners) listenerFn();
		expect(render).toHaveBeenCalledOnce();
		const captured = render.mock.calls[0]?.[0].children[0];
		expect(captured).not.toBe(actor.container);
		const meshes: Mesh[] = [];
		captured?.traverse((child) => {
			if (child instanceof Mesh) meshes.push(child);
		});
		expect(meshes.some((mesh) => mesh.geometry === actor.currentVisual.primary.geometry)).toBe(
			true,
		);
		const mask = meshes.find(
			(mesh) => mesh.material === actor.currentVisual.opticalOcclusion.material,
		);
		expect(mask?.visible).toBe(false);
		expect(actor.currentVisual.opticalOcclusion.visible).toBe(true);
		for (const listenerFn of beforeRenderListeners) listenerFn();
		expect(mask?.visible).toBe(false);
		actor.closed = true;
		for (const listenerFn of beforeRenderListeners) listenerFn();
		expect(render).toHaveBeenCalledTimes(2);
		Effect.runSync(ghosts.settleFx(actor));
		expect(ghost?.parent).toBe(layer);
		expect(tweens).toHaveLength(2);
		tweens[1]?.onCompleteFn?.();
		expect(ghost?.parent).toBeNull();
		expect(beforeRenderListeners).toHaveLength(0);
		expect(layer.children).toEqual([
			actor.container,
		]);
	});
	it("restores the renderer target and preserves the actor when ghost capture fails", () => {
		const failure = new Error("Capture failed.");
		const { actor, renderer, previousTarget, beforeRenderListeners, ghosts } = createFixtureFn(
			() => {
				throw failure;
			},
		);
		actor.container.updateWorldMatrix(true, true);
		const original = actor.container.matrix.clone();
		Effect.runSync(ghosts.beginFx(actor));
		for (const listenerFn of beforeRenderListeners) expect(listenerFn).toThrow(failure);
		expect(renderer.getRenderTarget()).toBe(previousTarget);
		expect(renderer.autoClear).toBe(false);
		expect(actor.container.matrix.equals(original)).toBe(true);
		expect(actor.closed).toBe(false);
		Effect.runSync(ghosts.closeFx);
	});
});
