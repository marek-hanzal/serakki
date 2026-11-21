import { Effect } from "effect";
import { Group, Mesh, BufferGeometry, MeshBasicNodeMaterial, Quaternion } from "three/webgpu";
import { expect, vi } from "vitest";
import { DefaultItemLighting } from "~/item-definition/constant/DefaultItemLighting";
import { DefaultAtmosphereLighting } from "~/atmosphere/constant/DefaultAtmosphereLighting";
import { createBoardLightingFx } from "~/game-scene/fx/createBoardLightingFx";
import { createArtworkLightSourcesFx } from "~/tile-rendering/fx/createArtworkLightSourcesFx";
import { createLightSourceIndexFx } from "~/tile-rendering/fx/createLightSourceIndexFx";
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

const ActorIds = {
	receiverFlat: 10001,
	receiverAdvanced: 10002,
	lamp: 10003,
};

const Uids = {
	glow: 1012,
	advancedNormal: 1013,
};

const MaterialUids = {
	advancedMaterial: 301,
	advancedArtwork: 302,
};

/**
 * One Board under advanced surface lighting with three ready faces in its actor store: a flat
 * receiver with Glow, an advanced Material receiver one cell below it and a red tinting lamp one
 * cell to its right. The light field and atmosphere bloom stay mocked by the test file.
 */
export const createMaterialSceneFn = async () => {
	const base = createItemFn(1);
	const advancedMaterial = createTestArtworkMaterial({
		materialUid: MaterialUids.advancedMaterial,
		artworkUid: MaterialUids.advancedArtwork,
		albedo: "advanced",
	});
	const receiverItem = {
		...base,
		id: ActorIds.receiverFlat,
		material: {
			...base.material,
			definition: {
				...base.material.definition,
				glow: {
					scale: 2.5,
					artworkUid: Uids.glow,
					color: "#FFFFFF",
					intensity: 1,
					offset: {
						x: 50,
						y: 25,
					},
					bloom: {
						intensity: 1,
						radius: 0.2,
					},
				},
			},
		},
	};
	const advancedItem = {
		...base,
		id: ActorIds.receiverAdvanced,
		material: {
			...advancedMaterial,
			normal: "advanced-normal",
			definition: {
				...advancedMaterial.definition,
				normal: {
					artworkUid: Uids.advancedNormal,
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
		id: ActorIds.lamp,
		lighting: {
			...DefaultItemLighting,
			shadow: false,
			occlusionColor: "#FFFFFF",
			source: {
				falloff: "physical",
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
	let listenerFn: (() => void) | undefined;
	const frames: DemandFrameLoop = {
		addBeforeRenderListenerFx: (nextListenerFn) =>
			Effect.sync(() => {
				listenerFn = nextListenerFn;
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
	const lighting = Effect.runSync(
		createBoardLightingFx({
			sourceIndex,
			time: 720,
			readEnvironmentFn: () => ({
				lighting: DefaultAtmosphereLighting,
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
				startTweenFx: () =>
					Effect.succeed({
						stopFx: Effect.void,
					}),
			}),
		),
	);
	return {
		base,
		advancedMaterial,
		receiverItem,
		advancedItem,
		receiver,
		advanced,
		primaryUpdate,
		advancedUpdate,
		sourceIndex,
		sourceUpdate,
		lighting,
		/** Runs the registered before-render preparation, as the frame loop would. */
		prepareFn: () => {
			if (listenerFn === undefined) throw new Error("Missing preparation listener.");
			listenerFn();
		},
		closeFn: () => {
			Effect.runSync(lighting.closeFx);
			Effect.runSync(destroyTileActorFx(receiver.actor));
			Effect.runSync(destroyTileActorFx(advanced.actor));
			Effect.runSync(destroyTileActorFx(lamp.actor));
			Effect.runSync(sources.closeFx);
			Effect.runSync(sourceIndex.closeFx);
			stage.clear();
		},
	};
};
