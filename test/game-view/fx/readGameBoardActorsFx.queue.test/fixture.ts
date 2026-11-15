import { timeConditions } from "~test/condition/support/timeConditions";
import { createTestMaterial } from "~test/artwork-material/support/createTestMaterial";
import { Effect } from "effect";
import { GameConfigFx } from "~/game-config/context/GameConfigFx";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import { RuntimeItemSchema } from "~/game-runtime/schema/RuntimeItemSchema";
import { readGameBoardActorsFx } from "~/game-view/fx/readGameBoardActorsFx";
import { RuntimeFx } from "~/game-runtime/context/RuntimeFx";

export const QueueTestUids = {
	producer: 11,
	supply: 12,
	blocker: 13,
	home: 21,
	remote: 22,
	atmosphere: 31,
	material: 41,
	artwork: 42,
	hero: 43,
	timed: 101,
	instant: 102,
	materialLine: 103,
	blockerPresent: 111,
	blockerPresentRules: 112,
	timedAvailable: 113,
	timedAvailableRules: 114,
	daytime: 1001,
	daytimeRules: 1002,
	nighttime: 1003,
	nighttimeRules: 1004,
} as const;
const U = QueueTestUids;
export const queueConfig = prepareGameConfigFn(
	GameConfigSchema.parse({
		groups: [],
		counters: [],
		materials: [
			createTestMaterial(U.material, U.artwork, "art"),
		],
		atmospheres: [
			{
				lighting: {
					shadowCapacity: 1,
					phases: [],
				},
				uid: U.atmosphere,
				title: "Default",
			},
		],
		cursors: {},
		meta: {
			id: "queue-actors",
			title: "Queue actors",
			defaultSpaceSize: {
				width: 6,
				height: 2,
			},
		},
		resources: {
			hero: U.hero,
		},
		start: {
			time: 720,
			currentSpaceUid: U.home,
			initialSpaceUids: [
				U.home,
			],
		},
		items: {
			[U.producer]: {
				ui: "detail",
				trigger: "open",
				uid: U.producer,
				title: "Producer",
				artwork: {
					materialUid: U.material,
					scale: 1,
				},
				production: {
					lines: [
						{
							uid: U.timed,
							title: "Timed",
							input: [],
							runWhile: U.timedAvailable,
							outcome: {
								type: "sequence",
								outcome: [],
							},
							runtimeMs: 1000,
							ui: "default",
						},
						{
							uid: U.instant,
							title: "Instant",
							input: [],
							outcome: {
								type: "sequence",
								outcome: [],
							},
							runtimeMs: 0,
							ui: "default",
						},
						{
							uid: U.materialLine,
							title: "Material",
							input: [
								{
									type: "materials",
									quantity: 1,
									query: {
										distance: "far",
										selector: {
											type: "item",
											itemUid: U.supply,
										},
									},
								},
							],
							outcome: {
								type: "sequence",
								outcome: [],
							},
							runtimeMs: 0,
							ui: "default",
						},
					],
				},
				conditions: [
					...timeConditions({
						daytime: U.daytime,
						daytimeRuleSet: U.daytimeRules,
						nighttime: U.nighttime,
						nighttimeRuleSet: U.nighttimeRules,
					}).conditions,
					...[
						{
							uid: U.blockerPresent,
							rulesUid: U.blockerPresentRules,
							title: "Blocker present",
							not: false,
						},
						{
							uid: U.timedAvailable,
							rulesUid: U.timedAvailableRules,
							title: "No blocker",
							not: true,
						},
					].map(({ uid, rulesUid, title, not }) => ({
						uid,
						title,
						root: {
							type: "group" as const,
							operator: "and" as const,
							uid: rulesUid,
							title,
							not,
							children: [
								{
									type: "range",
									min: 1,
									query: {
										distance: "far",
										selector: {
											type: "item",
											itemUid: U.blocker,
										},
									},
									not: false,
								},
							],
						},
					})),
				],
			},
			[U.supply]: {
				ui: "detail",
				trigger: "open",
				...timeConditions({
					daytime: 1011,
					daytimeRuleSet: 1012,
					nighttime: 1013,
					nighttimeRuleSet: 1014,
				}),
				uid: U.supply,
				title: "Supply",
				artwork: {
					materialUid: U.material,
					scale: 1,
				},
			},
			[U.blocker]: {
				ui: "detail",
				trigger: "open",
				...timeConditions({
					daytime: 1021,
					daytimeRuleSet: 1022,
					nighttime: 1023,
					nighttimeRuleSet: 1024,
				}),
				uid: U.blocker,
				title: "Blocker",
				artwork: {
					materialUid: U.material,
					scale: 1,
				},
			},
		},
		spaces: [
			{
				uid: U.home,
				title: "home",
				width: 6,
				height: 2,
				atmosphereUid: U.atmosphere,
				board: [],
			},
			{
				uid: U.remote,
				title: "remote",
				width: 6,
				height: 2,
				atmosphereUid: U.atmosphere,
				board: [],
			},
		],
	}),
);

/** Projection-only input declares issued identities explicitly; none is derived from its definition UID. */
export const runtimeItemFn = (
	id: number,
	revision: number,
	uid: number = U.producer,
	space = 1,
	x = 0,
) =>
	RuntimeItemSchema.parse({
		id,
		revision,
		item: queueConfig.itemById.get(uid),
		location: {
			space,
			position: {
				x,
				y: 0,
			},
		},
	});
export const queueRuntimeFn = () =>
	RuntimeSchema.parse({
		cheats: {
			everEnabled: false,
			speedUpGameplay: false,
		},
		time: 720,
		currentSpace: 1,
		spaces: [
			{
				id: 1,
				ownerId: 0,
				creatingDef: U.home,
				activeDef: U.home,
			},
			{
				id: 2,
				ownerId: 0,
				creatingDef: U.remote,
				activeDef: U.remote,
			},
		],
		items: [
			runtimeItemFn(3, 4),
			runtimeItemFn(5, 6, U.producer, 2),
			runtimeItemFn(7, 8, U.producer, 1, 2),
		],
		jobs: [],
	});
export const readActorsFx = (runtime: RuntimeSchema.Type) =>
	readGameBoardActorsFx({
		runtime,
	}).pipe(
		Effect.provideService(GameConfigFx, queueConfig),
		Effect.provideService(RuntimeFx, {
			read: Effect.succeed(runtime),
		}),
	);
export const readActorFn = (runtime: RuntimeSchema.Type, id = runtime.items[0]!.id) => {
	const actor = Effect.runSync(readActorsFx(runtime)).find((actor) => actor.id === id);
	if (actor === undefined) throw new Error(`Missing actor ${id}`);
	return actor;
};
