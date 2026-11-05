import { timeConditions } from "~test/condition/support/timeConditions";
import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { createTestMaterial } from "~test/artwork-material/support/createTestMaterial";
import { Effect } from "effect";
import { GameConfigFx } from "~/game-config/context/GameConfigFx";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import { RuntimeItemSchema } from "~/game-runtime/schema/RuntimeItemSchema";
import { readGameBoardActorsFx } from "~/game-view/fx/readGameBoardActorsFx";
import { RuntimeFx } from "~/game-runtime/context/RuntimeFx";

export const queueConfig = prepareGameConfigFn(
	GameConfigSchema.parse({
		materials: [
			createTestMaterial("art", "artwork:art"),
		],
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
		meta: {
			id: "queue-actors",
			title: "Queue actors",
			board: {
				width: 6,
				height: 2,
			},
		},
		resources: {
			hero: "hero",
		},
		start: {
			time: 720,
			currentSpaceUid: "home",
			initialSpaceUids: [
				"home",
			],
		},
		items: {
			producer: {
				ui: "simple-production",
				trigger: "open",
				uid: "producer",
				progress: "default",
				title: "Producer",
				artwork: {
					materialUid: "art",
					scale: 1,
				},
				lines: [
					{
						uid: "timed",
						title: "Timed",
						input: [],
						available: "condition:timed-available",
					},
					{
						uid: "instant",
						title: "Instant",
						input: [],
					},
					{
						uid: "material",
						title: "Material",
						input: [
							{
								type: "materials",
								quantity: 1,
								query: {
									distance: "far",
									selector: {
										type: "item",
										itemUid: "supply",
									},
								},
							},
						],
					},
				],
				production: {
					maxQueueSize: 3,
					lines: [
						{
							uid: "timed",
							lineUid: "timed",
							runtimeMs: 1000,
							default: true,
							ui: "default",
						},
						{
							uid: "instant",
							lineUid: "instant",
							runtimeMs: 0,
							default: false,
							ui: "default",
						},
						{
							uid: "material",
							lineUid: "material",
							runtimeMs: 0,
							default: false,
							ui: "default",
						},
					],
				},
				...timeConditions,
				conditions: [
					...timeConditions.conditions,
					...[
						{
							uid: "condition:fixture:fixture:0:disable",
							title: "Blocker present",
							not: false,
						},
						{
							uid: "condition:timed-available",
							title: "No blocker",
							not: true,
						},
					].map(({ uid, title, not }) => ({
						uid,
						title,
						ruleSets: [
							{
								uid: `ruleset:${uid}`,
								title,
								not,
								rules: [
									{
										type: "range",
										min: 1,
										query: {
											distance: "far",
											selector: {
												type: "item",
												itemUid: "blocker",
											},
										},
										not: false,
									},
								],
							},
						],
					})),
				],
			},
			supply: {
				ui: "simple-production",
				trigger: "open",
				...timeConditions,
				uid: "supply",
				progress: "default",
				title: "Supply",
				artwork: {
					materialUid: "art",
					scale: 1,
				},
				lines: [],
			},
			blocker: {
				ui: "simple-production",
				trigger: "open",
				...timeConditions,
				uid: "blocker",
				progress: "default",
				title: "Blocker",
				artwork: {
					materialUid: "art",
					scale: 1,
				},
				lines: [],
			},
		},
		spaces: [
			{
				uid: "home",
				title: "home",
				width: 6,
				height: 2,
				atmosphereUid: "atmosphere:default",
				board: [],
			},
			{
				uid: "remote",
				title: "remote",
				width: 6,
				height: 2,
				atmosphereUid: "atmosphere:default",
				board: [],
			},
		],
	}),
);

export const runtimeItemFn = (
	id: string,
	uid = "producer",
	space = readSpaceInstanceIdFn({
		spaceUid: "home",
	}),
	x = 0,
) =>
	RuntimeItemSchema.parse({
		id,
		revision: `revision:${id}`,
		item: queueConfig.itemById.get(uid),
		location: {
			scope: "board",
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
			enabled: false,
			everEnabled: false,
			speedUpGameplay: false,
		},
		time: 720,
		currentSpace: readSpaceInstanceIdFn({
			spaceUid: "home",
		}),
		spaceUidByInstance: {
			[readSpaceInstanceIdFn({
				spaceUid: "home",
			})]: "home",
			[readSpaceInstanceIdFn({
				spaceUid: "remote",
			})]: "remote",
		},
		defaultProductionByOwnerItemId: {},
		items: [
			runtimeItemFn("a"),
			runtimeItemFn(
				"b",
				"producer",
				readSpaceInstanceIdFn({
					spaceUid: "remote",
				}),
			),
			runtimeItemFn(
				"c",
				"producer",
				readSpaceInstanceIdFn({
					spaceUid: "home",
				}),
				2,
			),
		],
		jobs: [],
		jobQueue: [],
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

export const readActorFn = (runtime: RuntimeSchema.Type, id = "a") => {
	const actor = Effect.runSync(readActorsFx(runtime)).find((a) => a.id === id);
	if (actor === undefined) throw new Error(`Missing actor ${id}`);
	return actor;
};
