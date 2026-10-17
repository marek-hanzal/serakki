import { Effect } from "effect";
import { Container } from "pixi.js";
import { describe, expect, it, vi } from "vitest";

import { createDragOriginGhostsFx } from "~/tile-interaction/fx/createDragOriginGhostsFx";
import type { MainInteractionSurface } from "~/tile-interaction/type/MainInteractionSurface";
import { AnimationDriver } from "~/tile-rendering/service/AnimationDriver";
import type { PixiApplicationOwner } from "~/tile-rendering/service/PixiApplicationOwner";
import { createDragActor, item } from "~test/tile-interaction/fx/MainDragController.test/actors";

const createFixtureFn = (captureFn: (container: Container) => void = () => {}) => {
	const actor = createDragActor(item);
	const layer = new Container();
	layer.addChild(actor.container);
	const render = vi.fn(({ container }: { readonly container: Container }) =>
		captureFn(container),
	);
	const beforeRenderListeners = new Set<() => void>();
	const tweens: Array<Parameters<AnimationDriver["startTweenFx"]>[0]> = [];
	const animationDriver = {
		closeFx: Effect.void,
		createSpringFx: () => Effect.die("Unexpected spring."),
		startTweenFx: (tween) =>
			Effect.sync(() => {
				tweens.push(tween);
				return {
					stopFx: Effect.void,
				};
			}),
	} satisfies AnimationDriver;
	const surface = {
		readActorPoseFx: () =>
			Effect.succeed({
				layer,
				size: actor.size,
				x: 40,
				y: 80,
			}),
		readTargetFactsFx: () => Effect.die("Unexpected target read."),
		renderDropFeedbackFx: () => Effect.void,
		transientActorLayer: new Container(),
	} satisfies MainInteractionSurface;
	const ghosts = Effect.runSync(
		createDragOriginGhostsFx({
			application: {
				app: {
					renderer: {
						render,
						resolution: 1,
					},
				},
				frames: {
					addBeforeRenderListenerFx: (listenerFn: () => void) =>
						Effect.sync(() => {
							beforeRenderListeners.add(listenerFn);
							return () => beforeRenderListeners.delete(listenerFn);
						}),
				},
				// biome-ignore lint/nursery/noUnsafeTypeAssertion: The ghost test observes renderer calls without initializing a Pixi renderer; only resolution, render(), and frame listeners are exercised.
			} as unknown as PixiApplicationOwner,
			surface,
		}).pipe(Effect.provideService(AnimationDriver, animationDriver)),
	);
	return {
		actor,
		layer,
		render,
		beforeRenderListeners,
		tweens,
		ghosts,
	};
};

describe("drag origin ghosts", () => {
	it("retires old Board capture and callbacks while remaining reusable for the next Board", () => {
		const { actor, layer, beforeRenderListeners, tweens, ghosts } = createFixtureFn();
		Effect.runSync(ghosts.beginFx(actor));
		Effect.runSync(ghosts.settleFx(actor));
		const outgoing = layer.children[0];
		Effect.runSync(ghosts.clearFx);
		expect(outgoing?.destroyed).toBe(true);
		expect(beforeRenderListeners.size).toBe(0);
		Effect.runSync(ghosts.beginFx(actor));
		const incoming = layer.children[0];
		tweens[1]?.onCompleteFn?.();
		expect(incoming?.destroyed).toBe(false);
		expect(beforeRenderListeners.size).toBe(1);
		Effect.runSync(ghosts.closeFx);
		expect(beforeRenderListeners.size).toBe(0);
	});
	it("keeps a live non-interactive mirror below actors until settlement completes", () => {
		const { actor, layer, render, beforeRenderListeners, tweens, ghosts } = createFixtureFn();
		Effect.runSync(ghosts.beginFx(actor));
		const ghost = layer.children[0];
		expect(ghost?.label).toBe(`DragOriginGhost:${actor.item.id}:${actor.instanceId}`);
		expect(ghost?.eventMode).toBe("none");
		expect(ghost?.interactiveChildren).toBe(false);
		expect(layer.children[1]).toBe(actor.container);
		expect(beforeRenderListeners).toHaveLength(1);
		for (const listenerFn of beforeRenderListeners) listenerFn();
		expect(render).toHaveBeenCalledOnce();
		expect(render.mock.calls[0]?.[0]).toMatchObject({
			container: actor.container,
		});

		Effect.runSync(ghosts.settleFx(actor));
		expect(ghost?.destroyed).toBe(false);
		expect(tweens).toHaveLength(2);
		tweens[1]?.onCompleteFn?.();
		expect(ghost?.destroyed).toBe(true);
		expect(beforeRenderListeners).toHaveLength(0);
		expect(layer.children).toEqual([
			actor.container,
		]);
	});

	it("restores the actor transform group after capturing its drag ghost", () => {
		// Pixi enables a render group on every capture root; retaining it breaks scene-level glow transforms.
		const { actor, beforeRenderListeners, ghosts } = createFixtureFn((container) => {
			container.enableRenderGroup();
		});
		Effect.runSync(ghosts.beginFx(actor));
		for (const listenerFn of beforeRenderListeners) listenerFn();
		expect(actor.container.isRenderGroup).toBe(false);
		Effect.runSync(ghosts.closeFx);
	});

	it("restores the actor transform group when ghost capture fails", () => {
		const failure = new Error("Capture failed.");
		const { actor, beforeRenderListeners, ghosts } = createFixtureFn((container) => {
			container.enableRenderGroup();
			throw failure;
		});
		Effect.runSync(ghosts.beginFx(actor));
		for (const listenerFn of beforeRenderListeners) expect(listenerFn).toThrow(failure);
		expect(actor.container.isRenderGroup).toBe(false);
		Effect.runSync(ghosts.closeFx);
	});

	it("preserves a render group that the actor already owns", () => {
		const { actor, beforeRenderListeners, ghosts } = createFixtureFn((container) => {
			container.enableRenderGroup();
		});
		actor.container.enableRenderGroup();
		const group = actor.container.renderGroup;
		Effect.runSync(ghosts.beginFx(actor));
		for (const listenerFn of beforeRenderListeners) listenerFn();
		expect(actor.container.renderGroup).toBe(group);
		Effect.runSync(ghosts.closeFx);
	});
});
