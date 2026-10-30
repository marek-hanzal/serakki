// @vitest-environment jsdom
import { Effect } from "effect";
import { Container } from "pixi.js";
import { expect, it, vi } from "vitest";
import { DefaultItemLighting } from "~/item-definition/constant/DefaultItemLighting";
import { createBoardLightingFx } from "~/game-scene/fx/createBoardLightingFx";
import { createArtworkLightSourcesFx } from "~/tile-rendering/fx/createArtworkLightSourcesFx";
import { createMainActorStoreFx } from "~/tile-rendering/fx/createMainActorStoreFx";
import { destroyTileActorFx } from "~/tile-rendering/fx/destroyTileActorFx";
import { AnimationDriver } from "~/tile-rendering/service/AnimationDriver";
import { MainActorStore } from "~/tile-rendering/service/MainActorStore";
import type { PixiApplicationOwner } from "~/tile-rendering/service/PixiApplicationOwner";
import type { DemandFrameLoop } from "~/tile-rendering/service/DemandFrameLoop";
import {
	createHarnessFn,
	createItemFn,
} from "~test/tile-rendering/fx/TileActorUpdates.test/fixture";
import { createTestArtworkMaterial } from "~test/tile-rendering/support/createTestArtworkMaterial";

vi.mock("~/tile-rendering/fx/createLightFieldFx", () => ({
	createLightFieldFx: () =>
		Effect.succeed({
			updateFx: () => Effect.void,
			closeFx: Effect.void,
		}),
}));
vi.mock("~/tile-rendering/fx/createAtmosphereBloomFx", () => ({
	createAtmosphereBloomFx: () =>
		Effect.succeed({
			updateFx: () => Effect.void,
			closeFx: Effect.void,
		}),
}));

it("keeps flat layers illuminated beside advanced layers and drops the surface path after Disable", async () => {
	const base = createItemFn(1);
	const overlay = createTestArtworkMaterial("overlay");
	const receiverItem = {
		...base,
		compositeMaterial: {
			...overlay,
			definition: {
				...overlay.definition,
				specular: {
					factor: 1,
				},
			},
		},
	};
	const receiver = createHarnessFn(receiverItem);
	const lamp = createHarnessFn({
		...base,
		id: "lamp",
		lighting: {
			...DefaultItemLighting,
			shadow: false,
			occlusionColor: "#FFFFFF",
			source: {
				color: "#FF0000",
				intensity: 1,
				radius: 4,
				saturation: 1,
				itemTint: {
					color: "#FF0000",
					strength: 1,
				},
			},
		},
	});
	receiver.updateFn(receiverItem, 512);
	lamp.updateFn(lamp.actor.item, 512);
	lamp.actor.container.x = 512;
	await vi.waitFor(() => {
		expect(receiver.actor.currentVisual.textureState).toBe("ready");
		expect(lamp.actor.currentVisual.textureState).toBe("ready");
	});
	const primaryUpdate = vi
		.spyOn(receiver.actor.currentVisual.primaryLighting, "updateFx")
		.mockReturnValue(Effect.void);
	const overlayUpdate = vi
		.spyOn(receiver.actor.currentVisual.compositeLighting, "updateFx")
		.mockReturnValue(Effect.void);
	const stage = new Container();
	stage.addChild(receiver.actor.container, lamp.actor.container);
	const store = Effect.runSync(createMainActorStoreFx());
	Effect.runSync(store.setActorFx(receiver.actor));
	Effect.runSync(store.setActorFx(lamp.actor));
	let prepareFn: (() => void) | undefined;
	const frames: DemandFrameLoop = {
		addBeforeRenderListenerFx: (listenerFn) =>
			Effect.sync(() => {
				prepareFn = listenerFn;
				return () => undefined;
			}),
		closeFx: Effect.void,
		flushFx: Effect.void,
		invalidateFx: Effect.void,
		reportCriticalFailureFn: () => undefined,
		scheduleAfterRenderFx: () => Effect.succeed(() => undefined),
		scheduleFx: () => Effect.succeed(() => undefined),
	};
	const sources = Effect.runSync(createArtworkLightSourcesFx());
	const sourceUpdate = vi.spyOn(sources, "updateFx");
	const lighting = Effect.runSync(
		createBoardLightingFx({
			time: 0,
			readEnvironmentFn: () => ({}),
			application: {
				app: {
					screen: {
						width: 1280,
						height: 720,
					},
					renderer: {
						resolution: 1,
					},
				},
				stage,
				frames,
				// biome-ignore lint/nursery/noUnsafeTypeAssertion: This native fixture supplies only viewport data; the unrelated GPU light field is mocked.
			} as unknown as PixiApplicationOwner,
			surface: {
				lightingContainer: new Container(),
				bloomContainer: new Container(),
				readLayoutFn: () => ({
					kind: "board",
					cellSize: 512,
					columns: 3,
					rows: 3,
					width: 1536,
					height: 1536,
					x: 0,
					y: 0,
				}),
			},
			surfaceLighting: {
				sources,
				readSettingsFn: () => ({
					enabled: true,
					height: 1.25,
					view: "lit",
				}),
			},
		}).pipe(
			Effect.provideService(MainActorStore, store),
			Effect.provideService(AnimationDriver, {
				closeFx: Effect.void,
				createSpringFx: () => Effect.die("Unexpected spring"),
				startTweenFx: () => Effect.die("Unexpected tween"),
			}),
		),
	);
	try {
		if (prepareFn === undefined) throw new Error("Missing preparation listener.");
		prepareFn();
		expect(primaryUpdate.mock.lastCall?.[0].surface).toBeUndefined();
		expect(primaryUpdate.mock.lastCall?.[0].local.red).toBeGreaterThan(0);
		expect(overlayUpdate.mock.lastCall?.[0].surface).toBeDefined();
		expect(sourceUpdate).toHaveBeenCalledOnce();

		const disabled = {
			...receiverItem,
			compositeMaterial: overlay,
		};
		receiver.updateFn(disabled, 512);
		await vi.waitFor(() => expect(receiver.actor.currentVisual.item).toBe(disabled));
		const disabledPrimary = vi
			.spyOn(receiver.actor.currentVisual.primaryLighting, "updateFx")
			.mockReturnValue(Effect.void);
		const disabledOverlay = vi
			.spyOn(receiver.actor.currentVisual.compositeLighting, "updateFx")
			.mockReturnValue(Effect.void);
		prepareFn();
		expect(disabledPrimary.mock.lastCall?.[0].surface).toBeUndefined();
		expect(disabledOverlay.mock.lastCall?.[0].surface).toBeUndefined();
		expect(disabledOverlay.mock.lastCall?.[0].local.red).toBeGreaterThan(0);
		expect(sourceUpdate).toHaveBeenCalledOnce();

		const enabled = {
			...disabled,
			material: {
				...base.material,
				definition: {
					...base.material.definition,
					specular: {
						factor: 1,
					},
				},
			},
		};
		receiver.updateFn(enabled, 512);
		await vi.waitFor(() => expect(receiver.actor.currentVisual.item).toBe(enabled));
		const enabledPrimary = vi
			.spyOn(receiver.actor.currentVisual.primaryLighting, "updateFx")
			.mockReturnValue(Effect.void);
		const enabledOverlay = vi
			.spyOn(receiver.actor.currentVisual.compositeLighting, "updateFx")
			.mockReturnValue(Effect.void);
		prepareFn();
		expect(enabledPrimary.mock.lastCall?.[0].surface).toBeDefined();
		expect(enabledOverlay.mock.lastCall?.[0].surface).toBeUndefined();
		expect(enabledOverlay.mock.lastCall?.[0].local.red).toBeGreaterThan(0);
	} finally {
		Effect.runSync(lighting.closeFx);
		Effect.runSync(destroyTileActorFx(receiver.actor));
		Effect.runSync(destroyTileActorFx(lamp.actor));
		Effect.runSync(sources.closeFx);
		stage.destroy({
			children: true,
		});
	}
});
