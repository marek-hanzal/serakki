// @vitest-environment jsdom
import { destroyTileActorFx } from "~/tile-rendering/fx/destroyTileActorFx";
import { ActorAnimator } from "~/tile-rendering/service/ActorAnimator";
import { Effect } from "effect";
import { describe, expect, it, vi } from "vitest";
import { createPresentationRuntimeFx } from "~/game-scene/fx/createPresentationRuntimeFx";
import { createActorAnimatorFx } from "~/tile-rendering/fx/createActorAnimatorFx";
import { createTileActorFx } from "~/tile-rendering/fx/createTileActorFx";
import { runVisualReadinessFx } from "~/tile-rendering/fx/runVisualReadinessFx";
import { updateTileActorFx } from "~/tile-rendering/fx/updateTileActorFx";
import type { TileActorItem } from "~/tile-presentation/type/TileActorItem";
import { AnimationDriver } from "~/tile-rendering/service/AnimationDriver";
import { DemandFrameLoop } from "~/tile-rendering/service/DemandFrameLoop";
import type { ActorVisual } from "~/tile-rendering/type/ActorVisual";
import type { TileActor } from "~/tile-rendering/type/TileActor";
import type { TextureStore } from "~/tile-rendering/type/TextureStore";
import { createTestArtworkMaterial } from "~test/tile-rendering/support/createTestArtworkMaterial";
import { createTestTexture } from "~test/tile-rendering/support/createTestTexture";
import { createItemFn, palette } from "~test/tile-rendering/fx/TileActorUpdates.test/fixture";
import {
	createDragActor,
	createItem,
} from "~test/tile-interaction/fx/MainDragController.test/actors";
const ActorIds = {
	consumed: 10057,
	loading: 10058,
	canceled: 10059,
	autofill: 10060,
	outgoing: 10061,
	sameArt: 10062,
	originOutput: 10063,
	cancelledOutput: 10064,
};

const MaterialUids = {
	resourceOutgoingMaterial: 303,
	resourceOutgoingArtwork: 304,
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
		animator,
		createActor,
		frames,
		presentation,
		tweens,
	};
};

describe("scene presentation requests", () => {
	it("slides a disappearing actor along the Board and settles only after its pose lands", () => {
		const scene = harness();
		const actor = scene.createActor(ActorIds.consumed);
		const completed = vi.fn();
		Effect.runSync(
			scene.presentation.disappearFx({
				actor,
				slideTo: {
					x: 120,
					y: 60,
				},
				onCompleteFn: completed,
			}),
		);
		const [fade, shrink, slide] = scene.tweens;
		if (fade === undefined || shrink === undefined || slide === undefined)
			throw new Error("Expected the material departure tweens.");
		fade.updateFn(0.5);
		slide.updateFn(0.5);
		expect(actor.interactive).toBe(false);
		expect(actor.container.position).toMatchObject({
			x: 60,
			y: 30,
			z: 0,
		});
		expect(actor.opacity).toBe(0.5);
		fade.completeFn();
		shrink.completeFn();
		expect(Effect.runSync(scene.presentation.isSettledFx)).toBe(false);
		expect(completed).not.toHaveBeenCalled();
		slide.updateFn(1);
		slide.completeFn();
		expect(actor.container.position).toMatchObject({
			x: 120,
			y: 60,
			z: 0,
		});
		expect(Effect.runSync(scene.presentation.isSettledFx)).toBe(true);
		expect(completed).toHaveBeenCalledOnce();
	});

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

	it("bounds live artwork reversals and coalesces distinct replacements without restarting a canceled scene", async () => {
		const scene = harness();
		const texture = createTestTexture();
		const releases: Array<ReturnType<typeof vi.fn>> = [];
		const textures = {
			acquireAdvancedMaterialFn: () => ({
				releaseFn: () => {},
			}),
			acquireMaterialFn: () => {
				const releaseFn = vi.fn();
				releases.push(releaseFn);
				return {
					releaseFn,
					textureFx: Effect.succeed(texture),
					maskTextureFx: Effect.succeed(undefined),
				};
			},
		} satisfies TextureStore.Materials;
		const firstItem = createItemFn(0.8);
		const nextItemFn = (material: TileActorItem["material"]): TileActorItem => ({
			...firstItem,
			material,
		});
		const secondItem = nextItemFn(
			createTestArtworkMaterial({
				materialUid: 401,
				artworkUid: 402,
				albedo: "resource:second",
			}),
		);
		const actor = Effect.runSync(
			createTileActorFx({
				frames: scene.frames,
				item: firstItem,
				textures,
			}),
		);
		const updateFn = (item: TileActorItem) =>
			Effect.runSync(
				updateTileActorFx({
					actor,
					crossfadeArtworkFx: scene.presentation.crossfadeArtworkFx,
					frames: scene.frames,
					item,
					palette,
					size: 100,
					textures,
				}),
			);
		try {
			await vi.waitFor(() => expect(actor.currentVisual.textureState).toBe("ready"));
			updateFn(firstItem);
			const first = actor.currentVisual;
			updateFn(secondItem);
			await vi.waitFor(() =>
				expect(actor.currentVisual.item.material).toBe(secondItem.material),
			);
			const second = actor.currentVisual;
			scene.tweens.at(-1)?.updateFn(0.4);
			for (let index = 0; index < 4; index++) {
				const firstOpacity = first.opacity,
					secondOpacity = second.opacity;
				const previous = scene.tweens.at(-1);
				const reverse = index % 2 === 0;
				updateFn(reverse ? firstItem : secondItem);
				expect(actor.visuals.size).toBe(2);
				expect(actor.currentVisual).toBe(reverse ? first : second);
				expect(actor.pendingVisual).toBeNull();
				expect(previous?.stopped).toHaveBeenCalledOnce();
				previous?.completeFn();
				scene.tweens.at(-1)?.updateFn(0);
				expect(first.opacity).toBe(firstOpacity);
				expect(second.opacity).toBe(secondOpacity);
				scene.tweens.at(-1)?.updateFn(0.35);
			}
			expect(releases).toHaveLength(2);
			const active = actor.currentVisual;
			const activeOpacity = active.opacity;
			const oldTween = scene.tweens.at(-1);
			const tweenCount = scene.tweens.length;
			updateFn(
				nextItemFn(
					createTestArtworkMaterial({
						materialUid: 403,
						artworkUid: 404,
						albedo: "resource:superseded",
					}),
				),
			);
			const superseded = actor.pendingVisual;
			await vi.waitFor(() => expect(superseded?.textureState).toBe("ready"));
			expect(actor.currentVisual).toBe(active);
			expect(active.opacity).toBe(activeOpacity);
			expect(scene.tweens).toHaveLength(tweenCount);
			const latestItem = nextItemFn(
				createTestArtworkMaterial({
					materialUid: 405,
					artworkUid: 406,
					albedo: "resource:latest",
				}),
			);
			updateFn(latestItem);
			expect(superseded?.closed).toBe(true);
			const latest = actor.pendingVisual;
			await vi.waitFor(() => expect(latest?.textureState).toBe("ready"));
			expect(actor.visuals.size).toBe(3);
			expect(actor.currentVisual).toBe(active);
			expect(scene.tweens).toHaveLength(tweenCount);
			oldTween?.updateFn(1);
			oldTween?.completeFn();
			expect(actor.currentVisual).toBe(latest);
			expect(actor.pendingVisual).toBeNull();
			expect(actor.visuals.size).toBe(2);
			expect(active.opacity).toBe(1);
			expect(latest?.opacity).toBe(0);
			expect(scene.tweens).toHaveLength(tweenCount + 1);
			scene.tweens.at(-1)?.updateFn(0.25);
			updateFn(
				nextItemFn(
					createTestArtworkMaterial({
						materialUid: 407,
						artworkUid: 408,
						albedo: "resource:canceled",
					}),
				),
			);
			const pending = actor.pendingVisual;
			await vi.waitFor(() => expect(pending?.textureState).toBe("ready"));
			Effect.runSync(scene.presentation.cancelAllFx);
			expect(actor.currentVisual).toBe(pending);
			expect(actor.visuals.size).toBe(1);
			expect(pending?.closed).toBe(false);
			expect(pending?.opacity).toBe(1);
			expect(active.closed).toBe(true);
			expect(latest?.closed).toBe(true);
			expect(Effect.runSync(scene.presentation.isSettledFx)).toBe(true);
			for (const tween of scene.tweens) tween.completeFn();
			expect(scene.tweens).toHaveLength(tweenCount + 1);
			Effect.runSync(destroyTileActorFx(actor));
			for (const releaseFn of releases) expect(releaseFn).toHaveBeenCalledOnce();
		} finally {
			Effect.runSync(scene.presentation.closeFx);
			Effect.runSync(scene.animator.closeFx);
			Effect.runSync(destroyTileActorFx(actor));
			texture.dispose();
		}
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

	it("retires an outgoing actor during lifecycle takeover and leaves its replacement usable", () => {
		const scene = harness();
		const actor = scene.createActor(ActorIds.autofill);
		const outgoing = scene.createActor(ActorIds.outgoing);
		outgoing.currentVisual.item = {
			...outgoing.item,
			material: createTestArtworkMaterial({
				materialUid: MaterialUids.resourceOutgoingMaterial,
				artworkUid: MaterialUids.resourceOutgoingArtwork,
				albedo: "resource:outgoing",
			}),
		};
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
		const departed = vi.fn(() => Effect.runSync(destroyTileActorFx(outgoing)));
		Effect.runSync(
			scene.presentation.disappearFx({
				actor: outgoing,
				onCompleteFn: departed,
			}),
		);
		expect(outgoing.closed).toBe(true);
		expect(Effect.runSync(scene.presentation.isSettledFx)).toBe(true);
		const target = {
			x: 100,
			y: 0,
			size: 100,
		};
		const traveled = vi.fn();
		Effect.runSync(
			scene.presentation.travelFx({
				actor,
				target,
				readTargetFn: () => target,
				onCompleteFn: traveled,
			}),
		);
		expect(actor.opacity).toBe(1);
		expect(actor.lifecycleLayer.scale.x).toBe(1);
		scene.tweens[2]?.updateFn(0.5);
		expect(actor.container.position.x).toBe(50);
		expect(actor.container.position.z).toBeGreaterThan(0);
		expect(traveled).not.toHaveBeenCalled();
		scene.tweens[2]?.updateFn(1);
		scene.tweens[2]?.completeFn();
		expect(actor.container.position).toMatchObject({
			x: target.x,
			y: target.y,
			z: 0,
		});
		expect(Effect.runSync(scene.presentation.isSettledFx)).toBe(true);
		scene.tweens[0]?.completeFn();
		scene.tweens[1]?.completeFn();
		expect(completed).toHaveBeenCalledOnce();
		expect(departed).not.toHaveBeenCalled();
		expect(traveled).toHaveBeenCalledOnce();

		// A new autonomous identity with the same picture retires its predecessor
		// after readiness without briefly making the replacement translucent.
		const replacement = scene.createActor(ActorIds.sameArt, false);
		const retired = vi.fn(() => Effect.runSync(destroyTileActorFx(actor)));
		const tweenCount = scene.tweens.length;
		Effect.runSync(
			scene.presentation.crossfadeFx({
				incoming: replacement,
				outgoing: actor,
				onCompleteFn: retired,
			}),
		);
		expect(retired).not.toHaveBeenCalled();
		expect(actor.opacity).toBe(1);
		Effect.runSync(
			runVisualReadinessFx({
				kind: "complete",
				generation: replacement.currentVisual.textureGeneration,
				visual: replacement.currentVisual,
			}),
		);
		expect(replacement.opacity).toBe(1);
		expect(replacement.interactive).toBe(true);
		expect(actor.closed).toBe(true);
		expect(retired).toHaveBeenCalledOnce();
		expect(scene.tweens).toHaveLength(tweenCount);
		expect(Effect.runSync(scene.presentation.isSettledFx)).toBe(true);
		Effect.runSync(scene.presentation.closeFx);
		expect(retired).toHaveBeenCalledOnce();
	});

	it("lifts from the captured origin and lands on the retargeted cell at ground height", () => {
		const scene = harness();
		const actor = scene.createActor(ActorIds.originOutput, false);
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
		const actor = scene.createActor(ActorIds.cancelledOutput);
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
		scene.tweens[3]?.updateFn(0);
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
