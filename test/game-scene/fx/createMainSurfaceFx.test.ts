import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { createTestArtworkMaterial } from "~test/tile-rendering/support/createTestArtworkMaterial";
import type { GameViewSchema } from "~/game-view/schema/GameViewSchema";
import { MainActorStore } from "~/tile-rendering/service/MainActorStore";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { Effect } from "effect";
import { Application, Container } from "pixi.js";
import { describe, expect, it, vi } from "vitest";

import type { GameEngine } from "~/playable-game/type/GameEngine";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";

import type { TileActorItem } from "~/tile-presentation/type/TileActorItem";
import { createMainActorStoreFx } from "~/tile-rendering/fx/createMainActorStoreFx";
import type { DropFeedback } from "~/game-scene/service/DropFeedback";
import type { PixiApplicationOwner } from "~/tile-rendering/service/PixiApplicationOwner";
import { createMainSurfaceFx } from "~/game-scene/fx/createMainSurfaceFx";

vi.mock("pixi.js", () => {
	class Application {
		readonly screen = {
			height: 720,
			width: 1280,
		};
		readonly stage = new Container();
	}

	class Container {
		readonly children: Container[] = [];
		destroyCalls = 0;
		destroyed = false;
		eventMode = "auto";
		hitArea: unknown = null;
		mask: Container | null = null;
		parent: Container | null = null;
		visible = true;

		addChild(...children: Container[]) {
			for (const child of children) {
				child.parent?.removeChild(child);
				this.children.push(child);
				child.parent = this;
			}
		}

		removeChild(child: Container) {
			const index = this.children.indexOf(child);
			if (index >= 0) this.children.splice(index, 1);
			child.parent = null;
			return child;
		}

		destroy(options?: { readonly children?: boolean }) {
			this.destroyCalls += 1;
			if (this.destroyed) return;
			this.destroyed = true;
			if (options?.children === true) {
				for (const child of this.children) child.destroy(options);
			}
		}
	}

	class Graphics extends Container {
		clearCalls = 0;
		readonly rectangles: number[][] = [];
		clear() {
			this.clearCalls += 1;
			this.rectangles.length = 0;
			return this;
		}

		fill(_value: unknown) {
			return this;
		}

		rect(x: number, y: number, width: number, height: number) {
			this.rectangles.push([
				x,
				y,
				width,
				height,
			]);
			return this;
		}

		roundRect(_x: number, _y: number, _width: number, _height: number, _radius: number) {
			return this;
		}

		stroke(_value: unknown) {
			return this;
		}
	}

	class Rectangle {
		constructor(
			readonly x: number,
			readonly y: number,
			readonly width: number,
			readonly height: number,
		) {}
	}

	return {
		Application,
		Container,
		Graphics,
		Rectangle,
		RenderLayer: Container,
	};
});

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
		board: {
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
	const app = new Application();
	return {
		app,
		stage: app.stage,
		frames: {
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
	} satisfies PixiApplicationOwner;
};

const readTree = (root: Container): readonly Container[] => [
	root,
	...root.children.flatMap((child) => (child instanceof Container ? readTree(child) : [])),
];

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
		const screen = application.app.screen;
		const surface = Effect.runSync(
			createMainSurfaceFx({
				application,
				dropFeedback: {
					clearFx: Effect.void,
					closeFx: Effect.void,
					container: new Container(),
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
		expect(Effect.runSync(surface.readTargetFactsFx(2 * 512 + 1, 1)).target).toBeNull();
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
		expect(Effect.runSync(surface.readTargetFactsFx(2 * 512 + 1, 1)).target).not.toBeNull();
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
		expect(Effect.runSync(surface.readTargetFactsFx(1, 1)).commandTarget.kind).toBe(
			"unsupported",
		);
		expect(Effect.runSync(surface.readTargetFactsFx(2 * 512 + 1, 512 + 1)).target).toBeNull();
		expect(Effect.runSync(surface.readTargetFactsFx(2 * 512 + 1, 1)).target).not.toBeNull();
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
		const receivingMask = surface.lightingContainer.mask;
		if (!(receivingMask instanceof Container))
			throw new Error("Expected receiving-surface display mask.");
		expect(Reflect.get(receivingMask, "rectangles")).toEqual([
			[
				512,
				0,
				1536,
				512,
			],
			[
				0,
				512,
				1024,
				512,
			],
			[
				1536,
				512,
				512,
				512,
			],
			[
				0,
				1024,
				2048,
				512,
			],
		]);
		const maskDraws = Reflect.get(receivingMask, "clearCalls");
		Effect.runSync(surface.redrawFx);
		expect(Reflect.get(receivingMask, "clearCalls")).toBe(maskDraws);
	});

	it("destroys its owned display tree without closing borrowed drop feedback", () => {
		const application = createApplication();
		const stage = application.stage;
		const dropFeedbackContainer = new Container();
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
		const owned = stage.children.flatMap(readTree);

		Effect.runSync(surface.closeFx);
		Effect.runSync(surface.closeFx);

		for (const displayObject of owned) {
			if (displayObject === dropFeedbackDisplayObject) {
				expect(displayObject.destroyed).toBe(false);
				expect(Reflect.get(displayObject, "destroyCalls")).toBe(0);
				continue;
			}
			expect(displayObject.destroyed).toBe(true);
			expect(Reflect.get(displayObject, "destroyCalls")).toBe(1);
		}
		expect(stage.destroyed).toBe(false);
	});
});
