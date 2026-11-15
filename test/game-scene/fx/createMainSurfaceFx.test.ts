import { createTestArtworkMaterial } from "~test/tile-rendering/support/createTestArtworkMaterial";
import type { GameViewSchema } from "~/game-view/schema/GameViewSchema";
import { MainActorStore } from "~/tile-rendering/service/MainActorStore";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { Effect } from "effect";
import {
	Group,
	Scene,
	OrthographicCamera,
	Raycaster,
	Vector2,
	Vector3,
	Matrix4,
	Quaternion,
	Texture,
	Plane,
	type Object3D,
} from "three/webgpu";
import { describe, expect, it, vi } from "vitest";
import type { GameEngine } from "~/playable-game/type/GameEngine";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import type { TileActorItem } from "~/tile-presentation/type/TileActorItem";
import type { TileActor } from "~/tile-rendering/type/TileActor";
import { createMainActorStoreFx } from "~/tile-rendering/fx/createMainActorStoreFx";
import type { DropFeedback } from "~/game-scene/service/DropFeedback";
import type { SceneApplication } from "~/tile-rendering/service/SceneApplication";
import { createMainSurfaceFx } from "~/game-scene/fx/createMainSurfaceFx";
import { createTileActorFx } from "~/tile-rendering/fx/createTileActorFx";
import { updateTileActorFx } from "~/tile-rendering/fx/updateTileActorFx";
import { prepareTileActorFrameFx } from "~/tile-rendering/fx/prepareTileActorFrameFx";
const ActorIds = {
	back: 12001,
	front: 12002,
	boardFirst: 10053,
	boardSecond: 10054,
	boardFar: 10055,
	nextSpace: 10056,
};

const Uids = {
	atmosphereDefault: 1027,
	home: 1026,
	wide: 1028,
	cutout: 1029,
	small: 1030,
	remote: 1031,
	transformed: 1032,
};

const SurfaceIds = {
	home: 9001,
	remote: 9002,
};

const palette = {
	accent: 0x00ff00,
	danger: 0xff0000,
	overlay: 0x444444,
};

const config = GameConfigSchema.parse({
	groups: [],
	counters: [],
	materials: [],
	atmospheres: [
		{
			lighting: {
				shadowCapacity: 1,
				phases: [],
			},
			uid: Uids.atmosphereDefault,
			title: "Default",
		},
	],
	cursors: {},
	resources: {
		hero: 502,
	},
	meta: {
		id: "main-surface",
		title: "Main Surface",
		defaultSpaceSize: {
			height: 7,
			width: 11,
		},
	},
	start: {
		time: 720,
		currentSpaceUid: Uids.home,
		initialSpaceUids: [
			Uids.small,
			Uids.home,
		],
	},
	items: {},
	spaces: [
		{
			atmosphereUid: Uids.atmosphereDefault,
			uid: Uids.wide,
			title: "Wide",
			width: 4,
			height: 3,
			board: [],
		},
		{
			atmosphereUid: Uids.atmosphereDefault,
			uid: Uids.cutout,
			title: "Cutout",
			width: 4,
			height: 3,
			mask: [
				{
					x: 0,
					y: 0,
				},
				{
					x: 2,
					y: 1,
				},
			],
			board: [],
		},
		{
			atmosphereUid: Uids.atmosphereDefault,
			uid: Uids.small,
			title: "Small",
			width: 2,
			height: 1,
			board: [],
		},
		{
			uid: Uids.home,
			title: "home",
			width: 11,
			height: 7,
			atmosphereUid: Uids.atmosphereDefault,
			board: [],
		},
		{
			uid: Uids.remote,
			title: "remote",
			width: 11,
			height: 7,
			atmosphereUid: Uids.atmosphereDefault,
			board: [],
		},
	],
});

const transition = (
	space: number,
	spaceUidByInstance: Record<number, number> = {},
): GameViewSchema.Board => ({
	boardEpoch: 0,
	navigationNotice: null,
	space,
	spaceUid: spaceUidByInstance[space] ?? Uids.home,
	actors: [],
	environment: {
		atmosphereUid: null,
	},
});
const initialBoard = transition(SurfaceIds.home);

const game = {
	config: prepareGameConfigFn(config),
} satisfies Pick<GameEngine, "config">;

const createApplication = () => {
	const stage = new Group(),
		scene = new Scene();
	scene.add(stage);
	return {
		scene,
		camera: new OrthographicCamera(),
		screen: {
			width: 1280,
			height: 720,
		},
		stage,
		projectFn: ({ x, y }: { x: number; y: number }) => ({
			x,
			y,
		}),
		frames: {
			prepareFx: Effect.void,
			flushFx: Effect.void,
			invalidateFx: Effect.void,
			addBeforeRenderListenerFx: () => Effect.succeed(() => {}),
			scheduleFx: () => Effect.succeed(() => {}),
			scheduleAfterRenderFx: () => Effect.succeed(() => {}),
			closeFx: Effect.void,
			reportCriticalFailureFn: vi.fn(),
		},
		readCanvasPointFn: () => null,
		addResizeListenerFx: () => Effect.succeed(() => {}),
		closeFx: Effect.void,
		// biome-ignore lint/nursery/noUnsafeTypeAssertion: Surface tests exercise native scene geometry and canonical occupancy; they do not submit GPU work.
	} as unknown as SceneApplication;
};

const item = (
	id: number,
	location: TileActorItem["location"],
	material: TileActorItem["material"],
): TileActorItem => ({
	id,
	itemUid: 501,

	location,

	shortcutAvailable: false,
	running: false,
	artworkScale: 0.8,
	material,
});

describe("main surface", () => {
	it("keeps overlapping artwork's click and drop target independent of hover growth", async () => {
		const actorStore = Effect.runSync(createMainActorStoreFx());
		const application = createApplication();
		const { camera, stage, screen } = application;
		stage.scale.y = -1;
		camera.left = -screen.width;
		camera.right = screen.width;
		camera.top = screen.height;
		camera.bottom = -screen.height;
		camera.far = 200000;
		camera.up.set(0, 0, 1);
		// Center the camera between the two actors' ground anchors.
		const center = new Vector3(640 * (0.5 + 2 / 3), (-640 * 2) / 3, 0);
		camera.position
			.copy(center)
			.addScaledVector(new Vector3(1, -1, Math.sqrt(2 / 3)).normalize(), 65536);
		camera.lookAt(center);
		camera.updateProjectionMatrix();
		camera.updateMatrixWorld();
		const reflection = new Matrix4().makeScale(1, -1, 1);
		const billboardQuaternion = new Quaternion().setFromRotationMatrix(
			reflection
				.clone()
				.multiply(new Matrix4().makeRotationFromQuaternion(camera.quaternion))
				.multiply(reflection),
		);
		const screenPointFn = (point: Vector3) => {
			const ndc = point.clone().project(camera);
			return {
				x: ((ndc.x + 1) * screen.width) / 2,
				y: ((1 - ndc.y) * screen.height) / 2,
			};
		};
		const surface = Effect.runSync(
			createMainSurfaceFx({
				application: {
					...application,
					projectFn: ({ x, y }) => screenPointFn(new Vector3(x, -y, 0)),
				},
				dropFeedback: {
					clearFx: Effect.void,
					closeFx: Effect.void,
					container: new Group(),
					renderFx: () => Effect.void,
				},
				game,
				initialBoard,
				palette,
			}).pipe(Effect.provideService(MainActorStore, actorStore)),
		);
		const texture = new Texture();
		const textures = {
			acquireAdvancedMaterialFn: () => ({
				releaseFn: () => {},
			}),
			acquireMaterialFn: () => ({
				textureFx: Effect.succeed(texture),
				alphaBoundsFx: Effect.succeed({
					left: 0.05,
					right: 0.95,
					top: 0.05,
					bottom: 0.95,
				}),
				maskTextureFx: Effect.succeed(undefined),
				releaseFn: () => {},
			}),
			closeFx: Effect.void,
		};
		try {
			const actors: TileActor[] = [];
			for (const [id, x, material] of [
				[
					ActorIds.back,
					0,
					createTestArtworkMaterial({
						materialUid: 309,
						artworkUid: 310,
						albedo: "resource:back",
					}),
				],
				[
					ActorIds.front,
					1,
					createTestArtworkMaterial({
						materialUid: 311,
						artworkUid: 312,
						albedo: "resource:front",
					}),
				],
			] as const) {
				const projected = {
					...item(
						id,
						{
							space: initialBoard.space,
							position: {
								x,
								y: 0,
							},
						},
						material,
					),
					artworkScale: 1,
				};
				const actor = Effect.runSync(
					createTileActorFx({
						frames: application.frames,
						item: projected,
						textures,
					}),
				);
				Effect.runSync(actorStore.setActorFx(actor));
				const pose = Effect.runSync(surface.readActorPoseFx(projected));
				if (pose === null) throw new Error("Missing actor pose.");
				pose.layer.add(actor.container);
				actor.container.position.set(pose.x, pose.y, 0);
				Effect.runSync(
					updateTileActorFx({
						actor,
						crossfadeArtworkFx: () => Effect.void,
						frames: application.frames,
						item: projected,
						palette,
						size: pose.size,
						textures,
					}),
				);
				actors.push(actor);
			}
			const [back, front] = actors;
			if (back === undefined || front === undefined)
				throw new Error("Missing overlapping actors.");
			await vi.waitFor(() =>
				expect(actors.every((actor) => actor.currentVisual.textureState === "ready")).toBe(
					true,
				),
			);
			for (const actor of actors)
				Effect.runSync(
					prepareTileActorFrameFx({
						actor,
						billboardQuaternion,
						shadows: false,
					}),
				);
			Effect.runSync(actorStore.replaceCanonicalItemsFx(actors.map((actor) => actor.item)));
			application.scene.updateMatrixWorld(true);
			// Just outside the front face's alpha bounds, but over the back face.
			const pointer = screenPointFn(
				front.currentVisual.primary.localToWorld(new Vector3(-0.46, 0.5, 0)),
			);
			const ray = new Raycaster();
			ray.setFromCamera(
				new Vector2(
					(pointer.x / screen.width) * 2 - 1,
					1 - (pointer.y / screen.height) * 2,
				),
				camera,
			);
			const ground = ray.ray.intersectPlane(
				new Plane(new Vector3(0, 0, 1), 0),
				new Vector3(),
			);
			if (ground === null) throw new Error("Missing ground intersection.");
			const hit = Effect.runSync(surface.readHitActorFx(pointer));
			expect(hit?.item.id).toBe(back.item.id);

			const facts = Effect.runSync(surface.readTargetFactsFx(ground.x, -ground.y, hit));

			expect(facts.commandTarget).toMatchObject({
				occupant: {
					itemId: ActorIds.back,
				},
				location: back.item.location,
			});
			front.hoverLayer.scale.setScalar(1.08);
			expect(Effect.runSync(surface.readHitActorFx(pointer))?.item.id).toBe(back.item.id);
			expect(Effect.runSync(surface.readTargetFactsFx(ground.x, -ground.y))).toEqual(facts);
			expect(front.hoverLayer.scale.x).toBe(1.08);
			expect(
				ray.intersectObject(front.currentVisual.primary, false)[0]?.uv?.x,
			).toBeGreaterThan(0.05);
			// Authored scale and alpha padding still govern ordinary picking.
			front.hoverLayer.scale.setScalar(1);
			application.scene.updateMatrixWorld(true);
			const inside = screenPointFn(
				front.currentVisual.primary.localToWorld(new Vector3(-0.44, 0.5, 0)),
			);
			expect(Effect.runSync(surface.readHitActorFx(inside))?.item.id).toBe(front.item.id);
			const prepareFrontFx = prepareTileActorFrameFx({
				actor: front,
				billboardQuaternion,
				shadows: false,
			});
			front.dragging = true;
			Effect.runSync(prepareFrontFx);
			// Release clears the gesture flag before the next frame retires the foreground face.
			front.dragging = false;
			expect(Effect.runSync(surface.readHitActorFx(inside))?.item.id).toBe(back.item.id);
			Effect.runSync(prepareFrontFx);
			expect(Effect.runSync(surface.readHitActorFx(inside))?.item.id).toBe(front.item.id);
			// Lift still picks at ground height; non-hover scale channels still change the silhouette.
			front.container.position.z = 120;
			expect(Effect.runSync(surface.readHitActorFx(inside))?.item.id).toBe(front.item.id);
			front.visualLayer.scale.setScalar(0.5);
			expect(Effect.runSync(surface.readHitActorFx(inside))?.item.id).toBe(back.item.id);
			front.visualLayer.scale.setScalar(1);
			front.lifecycleLayer.scale.setScalar(0.5);
			expect(Effect.runSync(surface.readHitActorFx(inside))?.item.id).toBe(back.item.id);
			front.lifecycleLayer.scale.setScalar(1);
			front.container.position.z = 0;
			front.item = {
				...front.item,
				artworkScale: 0.6,
			};
			Effect.runSync(
				updateTileActorFx({
					actor: front,
					crossfadeArtworkFx: () => Effect.void,
					frames: application.frames,
					item: front.item,
					palette,
					size: front.size,
					textures,
				}),
			);
			expect(Effect.runSync(surface.readHitActorFx(inside))?.item.id).toBe(back.item.id);
		} finally {
			Effect.runSync(actorStore.closeFx);
			Effect.runSync(surface.closeFx);
			texture.dispose();
		}
	});

	it("reads coherent target facts from canonical occupancy across metadata, identity and layout changes", () => {
		const actorStore = Effect.runSync(createMainActorStoreFx());
		const boardFirst = item(
			ActorIds.boardFirst,
			{
				space: SurfaceIds.home,
				position: {
					x: 1,
					y: 0,
				},
			},
			createTestArtworkMaterial({
				materialUid: 301,
				artworkUid: 302,
				albedo: "resource:runtime:board-first",
			}),
		);
		const boardSecond = item(
			ActorIds.boardSecond,
			{
				space: SurfaceIds.home,
				position: {
					x: 2,
					y: 0,
				},
			},
			createTestArtworkMaterial({
				materialUid: 303,
				artworkUid: 304,
				albedo: "resource:runtime:board-second",
			}),
		);
		const boardFar = item(
			ActorIds.boardFar,
			{
				space: SurfaceIds.home,
				position: {
					x: 8,
					y: 4,
				},
			},
			createTestArtworkMaterial({
				materialUid: 305,
				artworkUid: 306,
				albedo: "resource:runtime:board-far",
			}),
		);
		Effect.runSync(
			actorStore.replaceCanonicalItemsFx([
				boardSecond,
				boardFar,
				boardFirst,
			]),
		);
		const application = createApplication();
		const screen = application.screen;
		const surface = Effect.runSync(
			createMainSurfaceFx({
				application,
				dropFeedback: {
					clearFx: Effect.void,
					closeFx: Effect.void,
					container: new Group(),
					renderFx: () => Effect.void,
				},
				game,
				initialBoard,
				palette,
			}).pipe(Effect.provideService(MainActorStore, actorStore)),
		);
		const firstPose = Effect.runSync(surface.readActorPoseFx(boardFirst));
		if (firstPose === null) throw new Error("Expected Board pose.");

		const firstFacts = Effect.runSync(
			surface.readTargetFactsFx(
				firstPose.x + firstPose.size / 2,
				firstPose.y + firstPose.size / 2,
			),
		);
		expect(firstFacts).toMatchObject({
			commandTarget: {
				kind: "slot",
				occupant: {
					itemId: boardFirst.id,
					itemUid: boardFirst.itemUid,
				},
			},
			occupant: boardFirst,
			target: {
				x: 1,
				y: 0,
			},
		});

		expect(
			Effect.runSync(
				surface.readTargetFactsFx(
					firstPose.x + firstPose.size / 2,
					firstPose.y + firstPose.size / 2,
					null,
				),
			),
		).toEqual(firstFacts);

		const revisedFirst = {
			...boardFirst,
		};
		Effect.runSync(
			actorStore.replaceCanonicalItemsFx([
				boardSecond,
				boardFar,
				revisedFirst,
			]),
		);
		const revisedFacts = Effect.runSync(
			surface.readTargetFactsFx(
				firstPose.x + firstPose.size / 2,
				firstPose.y + firstPose.size / 2,
			),
		);
		expect(revisedFacts.occupant).toBe(revisedFirst);
		expect(revisedFacts.stableKey).toBe(firstFacts.stableKey);
		expect(revisedFacts.commandTarget).toEqual(firstFacts.commandTarget);
		const transformedFirst = {
			...revisedFirst,
			itemUid: Uids.transformed,
		};
		Effect.runSync(
			actorStore.replaceCanonicalItemsFx([
				boardSecond,
				boardFar,
				transformedFirst,
			]),
		);
		const transformedFacts = Effect.runSync(
			surface.readTargetFactsFx(
				firstPose.x + firstPose.size / 2,
				firstPose.y + firstPose.size / 2,
			),
		);
		expect(transformedFacts.stableKey).not.toBe(revisedFacts.stableKey);
		expect(transformedFacts.commandTarget).toMatchObject({
			occupant: {
				itemId: boardFirst.id,
				itemUid: Uids.transformed,
			},
		});

		screen.width = 900;
		screen.height = 600;
		Effect.runSync(surface.redrawFx);
		const resizedPose = Effect.runSync(surface.readActorPoseFx(revisedFirst));
		if (resizedPose === null) throw new Error("Expected resized Board pose.");
		const resizedFacts = Effect.runSync(
			surface.readTargetFactsFx(
				resizedPose.x + resizedPose.size / 2,
				resizedPose.y + resizedPose.size / 2,
			),
		);
		expect(resizedFacts.occupant).toBe(transformedFirst);
		expect(resizedFacts.stableKey).not.toBe(transformedFacts.stableKey);

		const nextSpaceItem = item(
			ActorIds.nextSpace,
			{
				space: SurfaceIds.remote,
				position: {
					x: 1,
					y: 0,
				},
			},
			createTestArtworkMaterial({
				materialUid: 307,
				artworkUid: 308,
				albedo: "resource:runtime:next-space",
			}),
		);
		Effect.runSync(
			surface.setBoardFx(
				transition(SurfaceIds.remote, {
					[SurfaceIds.remote]: Uids.small,
				}),
			),
		);
		Effect.runSync(surface.redrawFx);
		expect(
			Effect.runSync(surface.readTargetFactsFx(2 * surface.readLayoutFn().cellSize + 1, 1))
				.target,
		).toBeNull();
		Effect.runSync(
			actorStore.replaceCanonicalItemsFx([
				nextSpaceItem,
			]),
		);
		expect(
			Effect.runSync(
				surface.readTargetFactsFx(
					resizedPose.x + resizedPose.size / 2,
					resizedPose.y + resizedPose.size / 2,
				),
			).occupant,
		).toBe(nextSpaceItem);
		Effect.runSync(
			surface.setBoardFx(
				transition(SurfaceIds.remote, {
					[SurfaceIds.remote]: Uids.wide,
				}),
			),
		);
		Effect.runSync(surface.redrawFx);
		expect(
			Effect.runSync(surface.readTargetFactsFx(2 * surface.readLayoutFn().cellSize + 1, 1))
				.target,
		).not.toBeNull();
		Effect.runSync(
			surface.setBoardFx(
				transition(SurfaceIds.remote, {
					[SurfaceIds.remote]: Uids.cutout,
				}),
			),
		);
		Effect.runSync(surface.redrawFx);
		const cellSize = surface.readLayoutFn().cellSize;
		expect(Effect.runSync(surface.readTargetFactsFx(1, 1)).commandTarget).toBeNull();
		expect(
			Effect.runSync(surface.readTargetFactsFx(2 * cellSize + 1, cellSize + 1)).target,
		).toBeNull();
		expect(
			Effect.runSync(surface.readTargetFactsFx(2 * surface.readLayoutFn().cellSize + 1, 1))
				.target,
		).not.toBeNull();
		expect(
			Effect.runSync(
				surface.readBoardPoseFx({
					space: SurfaceIds.remote,
					position: {
						x: 2,
						y: 1,
					},
				}),
			),
		).toBeNull();
		surface.ground.updateWorldMatrix(true, false);
		const ray = new Raycaster();
		const groundAtFn = (x: number, y: number) => {
			ray.set(new Vector3(x, y, 1000), new Vector3(0, 0, -1));
			return ray.intersectObject(surface.ground, false);
		};
		expect(groundAtFn(cellSize / 2, cellSize / 2)).toHaveLength(0);
		expect(groundAtFn(2.5 * cellSize, 1.5 * cellSize)).toHaveLength(0);
		expect(groundAtFn(2.5 * cellSize, cellSize / 2).length).toBeGreaterThan(0);
		const receivingGeometry = surface.ground.geometry;
		Effect.runSync(surface.redrawFx);
		expect(surface.ground.geometry).toBe(receivingGeometry);
	});

	it("destroys its owned display tree without closing borrowed drop feedback", () => {
		const application = createApplication();
		const stage = application.stage;
		const dropFeedbackContainer = new Group();
		const dropFeedbackDisplayObject = dropFeedbackContainer;
		const dropFeedback = {
			clearFx: Effect.void,
			closeFx: Effect.void,
			container: dropFeedbackContainer,
			renderFx: () => Effect.void,
		} satisfies DropFeedback;
		const surface = Effect.runSync(
			createMainSurfaceFx({
				application,
				dropFeedback,
				game,
				initialBoard,
				palette,
			}).pipe(
				Effect.provideService(MainActorStore, Effect.runSync(createMainActorStoreFx())),
			),
		);
		const disposed = vi.fn(),
			feedbackDetached = vi.fn();
		surface.ground.geometry.addEventListener("dispose", disposed);
		dropFeedbackDisplayObject.addEventListener("removed", feedbackDetached);
		const ownedRoot: Object3D | undefined = stage.children[0];
		Effect.runSync(surface.closeFx);
		Effect.runSync(surface.closeFx);
		expect(disposed).toHaveBeenCalledOnce();
		expect(feedbackDetached).toHaveBeenCalledOnce();
		expect(dropFeedbackDisplayObject.parent).toBeNull();
		expect(ownedRoot?.parent).toBeNull();
		expect(stage.children).toHaveLength(0);
	});
});
