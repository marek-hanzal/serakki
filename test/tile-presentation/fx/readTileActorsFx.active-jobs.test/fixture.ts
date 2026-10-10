import { Effect } from "effect";

import { GameConfigFx } from "~/game-config/context/GameConfigFx";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { checkRuntimeFx } from "~/game-runtime/fx/checkRuntimeFx";
import { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import { readTileActorsFx } from "~/tile-presentation/fx/readTileActorsFx";

export const sourceConfig = GameConfigSchema.parse({
	resources: {
		hero: "artwork:actor",
	},
	meta: {
		id: "active-job-projection",
		title: "Active job projection",
		runtime: "mini",
		board: {
			width: 1000,
			height: 3,
		},
	},
	start: {
		currentSpace: 0,
		spaces: [],
	},
	items: {
		actor: {
			uid: "actor",
			title: "Actor",
			artwork: {
				default: [
					"artwork:actor",
				],
				scale: 0.8,
			},
			maxQueueSize: 2,
			lines: [
				{
					uid: "line:actor",
					title: "Work",
					runtimeMs: 1000,
					input: [],
					rules: [],
				},
			],
		},
		filler: {
			uid: "filler",
			title: "Filler",
			artwork: {
				default: [
					"artwork:filler",
				],
				scale: 0.8,
			},
			lines: [],
		},
		material: {
			uid: "material",
			title: "Material",
			artwork: {
				default: [
					"artwork:material",
				],
				scale: 0.8,
			},
			lines: [],
			lifetime: {
				durationMs: 100,
				enable: true,
				rules: [],
			},
		},
	},
});
export const config = prepareGameConfigFn(sourceConfig);
export const game = {
	getResourceUrlFn: (uid: string) => `resource:${uid}`,
};

export const fixtureFn = (active = 5, total = 10): RuntimeSchema.Type =>
	RuntimeSchema.parse({
		cheats: {
			enabled: false,
			everEnabled: false,
			speedUpGameplay: false,
		},
		currentSpace: 0,
		templateUidBySpace: {},
		defaultLineByOwnerItemId: {},
		jobQueue: [],
		items: Array.from(
			{
				length: total,
			},
			(_, index) => ({
				id: `item:${index}`,
				revision: `revision:${index}`,
				item: index < active ? sourceConfig.items.actor : sourceConfig.items.filler,
				location: {
					scope: "board",
					space: index < active ? 0 : 1,
					position: {
						x: index % 1000,
						y: Math.floor(index / 1000),
					},
				},
			}),
		),
		jobs: Array.from(
			{
				length: active,
			},
			(_, index) => ({
				id: `job:${index}`,
				ownerItemId: `item:${index}`,
				lineUid: "line:actor",
				durationMs: 1000,
				remainingMs: 500,
			}),
		),
	});

export const controlsFn = (scope: "job" | "reserved" = "reserved") => {
	const runtime = fixtureFn();
	runtime.items[0].item.lines[0].input = [
		{
			type: "materials",
			mode: scope === "job" ? "consume" : "reserve",
			quantity: {
				min: 1,
				max: 1,
			},
			query: {
				distance: "far",
				selector: {
					type: "item",
					itemUid: "material",
				},
			},
		},
	];
	runtime.items.push({
		id: "material:expired",
		revision: "revision:expired",
		item: sourceConfig.items.material,
		location: {
			scope,
			jobId: "job:0",
			inputIndex: 0,
		},
		schedule: {
			remainingDurationMs: 0,
		},
	});
	runtime.items[1].item.lines[0].enable = false;
	runtime.jobs[2].remainingMs = 0;
	const terminal = runtime.items[3];
	terminal.item.units = {
		amount: 1,
	};
	terminal.remainingUnits = 0;
	terminal.location = {
		scope: "terminal",
		origin: {
			scope: "board",
			space: 0,
			position: {
				x: 3,
				y: 0,
			},
		},
	};
	runtime.jobs[3].terminalCause = "depleted";
	return RuntimeSchema.parse(runtime);
};

export const checkFn = (runtime: RuntimeSchema.Type) =>
	Effect.runSync(
		checkRuntimeFx({
			runtime,
		}).pipe(Effect.provideService(GameConfigFx, config)),
	).issues;

export const readFn = (runtime: RuntimeSchema.Type) =>
	Effect.runSync(
		readTileActorsFx({
			game,
			runtime,
		}).pipe(Effect.provideService(GameConfigFx, config)),
	);
