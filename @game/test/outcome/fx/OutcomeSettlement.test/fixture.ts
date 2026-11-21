import { Effect } from "effect";
import { z } from "zod";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { createStartedEngineFixtureFx } from "~test/engine-worker/support/createEngineFixtureFx";
import type { InitialCounterSchema } from "~/counter/schema/InitialCounterSchema";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import { createTestConfigFn } from "~test/game-config/support/createTestConfigFn";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import type { OutcomePlanSchema } from "~/outcome/schema/OutcomePlanSchema";
import type { OutcomeSchema } from "~/outcome/schema/OutcomeSchema";
import type { SpaceDestinationSchema } from "~/space/schema/SpaceDestinationSchema";

export const SettlementTestUids = {
	owner: 1,
	reward: 2,
	home: 31,
	cleared: 32,
	remote: 33,
	room2: 34,
	initial: 35,
	room7: 36,
	room4: 37,
	room9: 38,
	empty: 39,
	/** Never authored: navigation to it is rejected. */
	missingRoom3: 40,
	quiet: 61,
	ambient: 62,
	night: 63,
	charge: 71,
	run: 81,
	ownerNighttime: 103,
	ownerNighttimeGroup: 104,
	ownerReward: 105,
	ownerRewardGroup: 106,
} as const;
const uids = SettlementTestUids;

export const itemOutcome = {
	subject: "item" as const,
	type: "item",
	itemUid: uids.reward,
	quantity: {
		min: 1,
		max: 1,
	},
	placement: "drop",
} as const;
export const tableFn = <Outcome extends z.infer<typeof OutcomeSchema>>(outcome: readonly Outcome[]) => ({
	type: "sequence" as const,
	outcome: [
		...outcome,
	],
});
/** Engine event receipts narrowed to their tag; every other field stays as published. */
export const eventsFn = (events: readonly unknown[]) =>
	z
		.array(
			z
				.object({
					type: z.string(),
				})
				.catchall(z.unknown()),
		)
		.parse(events);
export const spaceFn = (space: z.infer<typeof SpaceDestinationSchema>) =>
	({
		type: "space",
		space,
	}) satisfies z.infer<typeof OutcomeSchema>;

/** The owner's gates: night (false at the noon start) and a reward anywhere on its Board. */
const ownerConditions = [
	{
		uid: uids.ownerNighttime,
		title: "Nighttime",
		root: {
			type: "group" as const,
			operator: "and" as const,
			uid: uids.ownerNighttimeGroup,
			title: "Nighttime",
			not: false,
			children: [
				{
					type: "time" as const,
					min: 36_000_000,
					max: 54_000_000,
					not: true,
				},
			],
		},
	},
	{
		uid: uids.ownerReward,
		title: "Reward nearby",
		root: {
			type: "group" as const,
			operator: "and" as const,
			uid: uids.ownerRewardGroup,
			title: "Reward nearby",
			not: false,
			children: [
				{
					type: "range" as const,
					min: 1,
					not: false,
					query: {
						distance: "far" as const,
						selector: {
							type: "item" as const,
							itemUid: uids.reward,
						},
					},
				},
			],
		},
	},
] satisfies NonNullable<ItemSchema.Type["conditions"]>;

export const configFn = (
	outcome: z.infer<typeof OutcomePlanSchema>,
	width = 3,
	counters?: readonly InitialCounterSchema.Type[],
) =>
	GameConfigSchema.parse({
		...createTestConfigFn({
			counters: [
				{
					uid: uids.charge,
					title: "Charge",
				},
			],
			items: [
				{
					uid: uids.owner,
					counters: counters && [
						...counters,
					],
					conditions: ownerConditions,
					production: {
						lines: [
							{
								uid: uids.run,
								title: "Run",
								description: "Run",
								input: [],
								outcome,
								runtimeMs: 0,
								ui: "default",
							},
						],
					},
				},
				{
					uid: uids.reward,
				},
			],
			spaces: [
				uids.home,
				uids.cleared,
				uids.remote,
				uids.room2,
				uids.initial,
				uids.room7,
				uids.room4,
				uids.room9,
				uids.empty,
			].map((uid) => ({
				uid,
				width,
				height: 1,
			})),
			start: {
				timeOfDayMs: 43_200_000,
				currentSpaceUid: uids.home,
				initialSpaceUids: [
					uids.home,
				],
			},
		}),
		music: {
			playlists: Object.fromEntries(
				[
					uids.quiet,
					uids.ambient,
					uids.night,
				].map((uid) => [
					uid,
					{
						title: `Playlist ${uid}`,
						tracks: [],
					},
				]),
			),
		},
	});

/** Starts `config` with the owner prepended at home (0,0); `stepFn` returns the tagged receipts. */
export const setupFx = Effect.fn(function* (config: ReturnType<typeof configFn>) {
	const home = config.spaces.find(({ uid }) => uid === uids.home);
	if (home === undefined) throw new Error("Settlement fixture lost its home.");
	home.board.unshift({
		itemUid: uids.owner,
		x: 0,
		y: 0,
	});
	const engine = yield* createStartedEngineFixtureFx({
		config: prepareGameConfigFn(config),
	});
	const initial = engine.readCheckpointFn(),
		owner = initial.state.items.find(({ itemUid }) => itemUid === uids.owner);
	if (owner === undefined) throw new Error("Settlement fixture lost its actor.");
	return {
		engine,
		initial,
		owner,
		startFn: (productionUid: number = uids.run) =>
			engine.resultFn(engine.startLineFn(owner.id, productionUid)),
		stepFn: (steps = 1) => {
			const reply = engine.advanceFn(steps);
			engine.resultFn(reply);
			return eventsFn(reply.events);
		},
	};
});
