import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { createTestArtworkMaterial } from "~test/tile-rendering/support/createTestArtworkMaterial";
import type { GameViewSchema } from "~/game-view/schema/GameViewSchema";
import { MainActorStore } from "~/tile-rendering/service/MainActorStore";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { Effect } from "effect";
import { Group, Scene, OrthographicCamera, Raycaster, Vector3, type Object3D } from "three/webgpu";
import { describe, expect, it, vi } from "vitest";

import type { GameEngine } from "~/playable-game/type/GameEngine";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";

import type { TileActorItem } from "~/tile-presentation/type/TileActorItem";
import { createMainActorStoreFx } from "~/tile-rendering/fx/createMainActorStoreFx";
import type { DropFeedback } from "~/game-scene/service/DropFeedback";
import type { SceneApplication } from "~/tile-rendering/service/SceneApplication";
import { createMainSurfaceFx } from "~/game-scene/fx/createMainSurfaceFx";

const palette = {
	accent: 0x00ff00,
	danger: 0xff0000,
	line: 0x333333,
	overlay: 0x444444,
	overlayForeground: 0xffffff,
};

const config = GameConfigSchema.parse({
	materials: [],
	atmospheres: [
		{
			lighting: {
				type: "off",
				maxBrightness: 0.9,
				shadowCapacity: 1,
			},
			uid: "atmosphere:default",
			title: "Default",
		},
	],
	cursors: {},
	resources: {
		hero: "tile",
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
		currentSpaceUid: "home",
		initialSpaceUids: [
			"small",
		],
	},
	items: {},
	spaces: [
		{
			atmosphereUid: "atmosphere:default",
			uid: "wide",
			title: "Wide",
			width: 4,
			height: 3,
			board: [],
		},
		{
			atmosphereUid: "atmosphere:default",
			uid: "cutout",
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
			atmosphereUid: "atmosphere:default",
			uid: "small",
			title: "Small",
			width: 2,
			height: 1,
			board: [],
		},
		{
			uid: "home",
			title: "home",
			width: 11,
			height: 7,
			atmosphereUid: "atmosphere:default",
			board: [],
		},
		{
			uid: "remote",
			title: "remote",
			width: 11,
			height: 7,
			atmosphereUid: "atmosphere:default",
			board: [],
		},
	],
});

const transition = (
	space: string,
	spaceUidByInstance: Record<string, string> = {},
): GameViewSchema.Board => ({
	boardEpoch: 0,
	navigationNotice: null,
	space,
	spaceUid: spaceUidByInstance[space] ?? "home",
	actors: [],
	deliveries: [],
	environment: {
		atmosphereUid: null,
		assignmentRevision: 0,
	},
});
const initialBoard = transition(
	readSpaceInstanceIdFn({
		spaceUid: "home",
	}),
);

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

const item = (id: string, location: TileActorItem["location"]): TileActorItem => ({
	id,
	itemUid: id,

	location,

	shortcutAvailable: false,
	running: false,
	artworkScale: 0.8,
	material: createTestArtworkMaterial(`resource:${id}`),
});

describe("main surface", () => {
	it("reads coherent target facts from canonical occupancy across metadata, identity and layout changes", () => {
		const actorStore = Effect.runSync(createMainActorStoreFx());
		const boardFirst = item("runtime:board-first", {
			scope: "board",
			space: readSpaceInstanceIdFn({
				spaceUid: "home",
			}),
			position: {
				x: 1,
				y: 0,
			},
		});
		const boardSecond = item("runtime:board-second", {
			scope: "board",
			space: readSpaceInstanceIdFn({
				spaceUid: "home",
			}),
			position: {
				x: 2,
				y: 0,
			},
		});
		const boardFar = item("runtime:board-far", {
			scope: "board",
			space: readSpaceInstanceIdFn({
				spaceUid: "home",
			}),
			position: {
				x: 8,
				y: 4,
			},
		});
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

		const revisedFirst = {
			...boardFirst,
			badgeCount: 3,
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
			itemUid: "transformed",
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
				itemUid: "transformed",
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

		const nextSpaceItem = item("runtime:next-space", {
			scope: "board",
			space: readSpaceInstanceIdFn({
				spaceUid: "remote",
			}),
			position: {
				x: 1,
				y: 0,
			},
		});
		Effect.runSync(
			surface.setBoardFx(
				transition(
					readSpaceInstanceIdFn({
						spaceUid: "remote",
					}),
					{
						[readSpaceInstanceIdFn({
							spaceUid: "remote",
						})]: "small",
					},
				),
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
				transition(
					readSpaceInstanceIdFn({
						spaceUid: "remote",
					}),
					{
						[readSpaceInstanceIdFn({
							spaceUid: "remote",
						})]: "wide",
					},
				),
			),
		);
		Effect.runSync(surface.redrawFx);
		expect(
			Effect.runSync(surface.readTargetFactsFx(2 * surface.readLayoutFn().cellSize + 1, 1))
				.target,
		).not.toBeNull();
		Effect.runSync(
			surface.setBoardFx(
				transition(
					readSpaceInstanceIdFn({
						spaceUid: "remote",
					}),
					{
						[readSpaceInstanceIdFn({
							spaceUid: "remote",
						})]: "cutout",
					},
				),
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
					scope: "board",
					space: readSpaceInstanceIdFn({
						spaceUid: "remote",
					}),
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
