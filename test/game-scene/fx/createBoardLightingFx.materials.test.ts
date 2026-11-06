// @vitest-environment jsdom
import { Effect } from "effect";
import { Group, Mesh, BufferGeometry, MeshBasicNodeMaterial, Quaternion } from "three/webgpu";
import { expect, it, vi } from "vitest";
import { DefaultItemLighting } from "~/item-definition/constant/DefaultItemLighting";
import { DefaultAtmosphereLighting } from "~/atmosphere/constant/DefaultAtmosphereLighting";
import { createBoardLightingFx } from "~/game-scene/fx/createBoardLightingFx";
import { createArtworkLightSourcesFx } from "~/tile-rendering/fx/createArtworkLightSourcesFx";
import { createLightSourceIndexFx } from "~/tile-rendering/fx/createLightSourceIndexFx";
import { createLightFieldFx } from "~/tile-rendering/fx/createLightFieldFx";
import { createMainActorStoreFx } from "~/tile-rendering/fx/createMainActorStoreFx";
import { destroyTileActorFx } from "~/tile-rendering/fx/destroyTileActorFx";
import { AnimationDriver } from "~/tile-rendering/service/AnimationDriver";
import { MainActorStore } from "~/tile-rendering/service/MainActorStore";
import type { SceneApplication } from "~/tile-rendering/service/SceneApplication";
import type { DemandFrameLoop } from "~/tile-rendering/service/DemandFrameLoop";
import {
	createHarnessFn,
	createItemFn,
} from "~test/tile-rendering/fx/TileActorUpdates.test/fixture";
import { createTestArtworkMaterial } from "~test/tile-rendering/support/createTestArtworkMaterial";

vi.mock("~/tile-rendering/fx/createLightFieldFx", () => ({
	createLightFieldFx: vi.fn(() =>
		Effect.succeed({
			captureFx: Effect.void,
			updateFx: () => Effect.void,
			closeFx: Effect.void,
		}),
	),
}));
vi.mock("~/tile-rendering/fx/createAtmosphereBloomFx", () => ({
	createAtmosphereBloomFx: () =>
		Effect.succeed({
			updateFx: () => Effect.void,
			closeFx: Effect.void,
		}),
}));

it("keeps flat Items illuminated beside advanced Items and drops the surface path after Disable", async () => {
	const base = createItemFn(1);
	const advancedMaterial = createTestArtworkMaterial("advanced");
	const receiverItem = {
		...base,
		id: "receiver:flat",
	};
	const advancedItem = {
		...base,
		id: "receiver:advanced",
		material: {
			...advancedMaterial,
			normal: "advanced-normal",
			definition: {
				...advancedMaterial.definition,
				normal: {
					artworkUid: "advanced-normal",
					strength: 1,
					influence: 1,
				},
				specular: {
					factor: 1,
				},
			},
		},
	};
	const receiver = createHarnessFn(receiverItem);
	const advanced = createHarnessFn(advancedItem);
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
	advanced.updateFn(advancedItem, 512);
	advanced.actor.container.position.y = 512;
	lamp.updateFn(lamp.actor.item, 512);
	lamp.actor.container.position.x = 512;
	await vi.waitFor(() => {
		expect(receiver.actor.currentVisual.textureState).toBe("ready");
		expect(advanced.actor.currentVisual.textureState).toBe("ready");
		expect(lamp.actor.currentVisual.textureState).toBe("ready");
	});
	const primaryUpdate = vi
		.spyOn(receiver.actor.currentVisual.primaryLighting, "updateFx")
		.mockReturnValue(Effect.void);
	const advancedUpdate = vi
		.spyOn(advanced.actor.currentVisual.primaryLighting, "updateFx")
		.mockReturnValue(Effect.void);
	const stage = new Group();
	stage.add(receiver.actor.container, advanced.actor.container, lamp.actor.container);
	const store = Effect.runSync(createMainActorStoreFx());
	Effect.runSync(store.setActorFx(receiver.actor));
	Effect.runSync(store.setActorFx(advanced.actor));
	Effect.runSync(store.setActorFx(lamp.actor));
	let prepareFn: (() => void) | undefined;
	const frames: DemandFrameLoop = {
		addBeforeRenderListenerFx: (listenerFn) =>
			Effect.sync(() => {
				prepareFn = listenerFn;
				return () => undefined;
			}),
		closeFx: Effect.void,
		prepareFx: Effect.void,
		flushFx: Effect.void,
		invalidateFx: Effect.void,
		reportCriticalFailureFn: () => undefined,
		scheduleAfterRenderFx: () => Effect.succeed(() => undefined),
		scheduleFx: () => Effect.succeed(() => undefined),
	};
	const sources = Effect.runSync(createArtworkLightSourcesFx());
	const sourceIndex = Effect.runSync(createLightSourceIndexFx());
	const sourceUpdate = vi.spyOn(sources, "updateFx");
	const startTweenFx = vi.fn<AnimationDriver["startTweenFx"]>(() =>
		Effect.succeed({
			stopFx: Effect.void,
		}),
	);
	const atmosphere = {
		...DefaultAtmosphereLighting,
		frames: DefaultAtmosphereLighting.frames.map((point) =>
			point.time === 810
				? {
						...point,
						frame: {
							...point.frame,
							body: {
								angle: 270,
								strength: 0.28,
							},
						},
					}
				: point,
		),
	};
	const lighting = Effect.runSync(
		createBoardLightingFx({
			sourceIndex,
			time: 720,
			readEnvironmentFn: () => ({
				lighting: atmosphere,
			}),
			application: {
				screen: {
					width: 1280,
					height: 720,
				},
				view: {
					x: 0,
					y: 0,
					scale: 1,
				},
				billboardQuaternion: new Quaternion(),
				atmosphereFog: {
					updateFx: () => Effect.void,
					closeFx: Effect.void,
				},
				atmosphereBloom: {
					updateFx: () => Effect.void,
				},
				stage,
				frames,
				// biome-ignore lint/nursery/noUnsafeTypeAssertion: This native fixture supplies only viewport data; the unrelated GPU light field is mocked.
			} as unknown as SceneApplication,
			surface: {
				ground: new Mesh(new BufferGeometry(), new MeshBasicNodeMaterial()),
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
				startTweenFx,
			}),
		),
	);
	try {
		if (prepareFn === undefined) throw new Error("Missing preparation listener.");
		prepareFn();
		expect(primaryUpdate.mock.lastCall?.[0].surface).toBeUndefined();
		expect(primaryUpdate.mock.lastCall?.[0].local.red).toBeGreaterThan(0);
		expect(advancedUpdate.mock.lastCall?.[0].surface).toBeDefined();
		expect(advancedUpdate.mock.lastCall?.[0].surface?.sourceIndex).toBe(sourceIndex.frame);
		expect(vi.mocked(createLightFieldFx).mock.lastCall?.[0].sourceIndex).toBe(
			sourceIndex.frame,
		);
		expect(sourceUpdate).toHaveBeenCalledOnce();
		const noonKey = advancedUpdate.mock.lastCall?.[0].surface?.celestialLight;
		expect(noonKey?.[0]).toBeLessThan(0);
		expect(noonKey?.[1]).toBeGreaterThan(0);
		expect(noonKey?.[2]).toBe(0.28);

		Effect.runSync(lighting.setStaticTimeFx(810));
		prepareFn();
		const afternoonKey = advancedUpdate.mock.lastCall?.[0].surface?.celestialLight;
		expect(afternoonKey?.[0]).toBeGreaterThan(0);
		expect(afternoonKey?.[2]).toBe(noonKey?.[2]);
		Effect.runSync(lighting.setStaticTimeFx(720));

		Effect.runSync(lighting.setTimeFx(0));
		const midnight = startTweenFx.mock.lastCall?.[0];
		if (midnight === undefined) throw new Error("Missing clock handoff.");
		midnight.onUpdateFn((midnight.from + midnight.to) / 2);
		prepareFn();
		const visibleKey = advancedUpdate.mock.lastCall?.[0].surface?.celestialLight;
		expect(visibleKey?.[2]).toBeCloseTo(0.23);
		Effect.runSync(lighting.setTimeFx(420));
		const retarget = startTweenFx.mock.lastCall?.[0];
		if (retarget === undefined || retarget === midnight)
			throw new Error("Missing clock retarget.");
		retarget.onUpdateFn(retarget.from);
		prepareFn();
		expect(advancedUpdate.mock.lastCall?.[0].surface?.celestialLight).toEqual(visibleKey);
		// Settle before exercising the material swap assertions below.
		Effect.runSync(lighting.setStaticTimeFx(0));
		prepareFn();
		expect(advancedUpdate.mock.lastCall?.[0].surface?.celestialLight?.[2]).toBe(0.18);
		const uploadsBeforeDisable = sourceUpdate.mock.calls.length;

		const disabled = {
			...advancedItem,
			material: advancedMaterial,
		};
		advanced.updateFn(disabled, 512);
		await vi.waitFor(() => expect(advanced.actor.currentVisual.item).toBe(disabled));
		const disabledPrimary = vi
			.spyOn(receiver.actor.currentVisual.primaryLighting, "updateFx")
			.mockReturnValue(Effect.void);
		const disabledAdvanced = vi
			.spyOn(advanced.actor.currentVisual.primaryLighting, "updateFx")
			.mockReturnValue(Effect.void);
		prepareFn();
		expect(disabledPrimary.mock.lastCall?.[0].surface).toBeUndefined();
		expect(disabledAdvanced.mock.lastCall?.[0].surface).toBeUndefined();
		expect(disabledAdvanced.mock.lastCall?.[0].local.red).toBeGreaterThan(0);
		expect(sourceUpdate).toHaveBeenCalledTimes(uploadsBeforeDisable);

		const enabled = {
			...receiverItem,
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
		const flatAdvanced = vi
			.spyOn(advanced.actor.currentVisual.primaryLighting, "updateFx")
			.mockReturnValue(Effect.void);
		prepareFn();
		expect(enabledPrimary.mock.lastCall?.[0].surface).toBeDefined();
		expect(enabledPrimary.mock.lastCall?.[0].surface?.sourceIndex).toBe(sourceIndex.frame);
		expect(flatAdvanced.mock.lastCall?.[0].surface).toBeUndefined();
		expect(flatAdvanced.mock.lastCall?.[0].local.red).toBeGreaterThan(0);
		receiver.actor.dragging = true;
		prepareFn();
		expect(receiver.actor.currentVisual.primary.layers.isEnabled(1)).toBe(true);
		expect(receiver.actor.currentVisual.primary.material.depthTest).toBe(false);
		expect(receiver.actor.currentVisual.primary.renderOrder).toBeGreaterThan(
			advanced.actor.currentVisual.badge.renderOrder,
		);
		receiver.actor.dragging = false;
		prepareFn();
		expect(receiver.actor.currentVisual.primary.layers.isEnabled(0)).toBe(true);
		expect(receiver.actor.currentVisual.primary.material.depthTest).toBe(true);
	} finally {
		Effect.runSync(lighting.closeFx);
		Effect.runSync(destroyTileActorFx(receiver.actor));
		Effect.runSync(destroyTileActorFx(advanced.actor));
		Effect.runSync(destroyTileActorFx(lamp.actor));
		Effect.runSync(sources.closeFx);
		Effect.runSync(sourceIndex.closeFx);
		stage.clear();
	}
});
