import type { GameViewSchema } from "~/game-view/schema/GameViewSchema";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { Effect } from "effect";
import { Group, Scene, OrthographicCamera } from "three/webgpu";
import { vi } from "vitest";
import type { GameEngine } from "~/playable-game/type/GameEngine";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import type { TileActorItem } from "~/tile-presentation/type/TileActorItem";
import type { SceneApplication } from "~/tile-rendering/service/SceneApplication";
export const ActorIds = {
	back: 12001,
	front: 12002,
};

const Uids = {
	atmosphereDefault: 1027,
	home: 1026,
	wide: 1028,
	cutout: 1029,
	small: 1030,
	remote: 1031,
};

const SurfaceIds = {
	home: 9001,
};

export const palette = {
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
		timeOfDayMs: 43_200_000,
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
export const initialBoard = transition(SurfaceIds.home);

export const game = {
	config: prepareGameConfigFn(config),
} satisfies Pick<GameEngine, "config">;

export const createApplication = () => {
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

export const item = (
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
