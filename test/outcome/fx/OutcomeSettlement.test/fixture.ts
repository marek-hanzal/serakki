import type { InitialCounterSchema } from "~/counter/schema/InitialCounterSchema";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import type { RuntimeIdSchema } from "~/runtime-identity/schema/RuntimeIdSchema";
import { timeConditions } from "~test/condition/support/timeConditions";
import { startFx } from "~/game-start/fx/startFx";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { createTestMaterial } from "~test/artwork-material/support/createTestMaterial";
import { Effect } from "effect";
import { match } from "ts-pattern";
import { spawnItemFx } from "~test/support/spawnItemFx";
import { GameConfigFx } from "~/game-config/context/GameConfigFx";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { modifyRuntimeFx } from "~/game-runtime/fx/modifyRuntimeFx";
import { resolveOutcomeTableFx } from "~/outcome/fx/resolveOutcomeTableFx";
import { applyOutcomeTableFx } from "~/outcome/fx/applyOutcomeTableFx";
import type { OutcomePlanSchema } from "~/outcome/schema/OutcomePlanSchema";
import type { OutcomeSchema } from "~/outcome/schema/OutcomeSchema";
import type { SpaceDestinationSchema } from "~/space/schema/SpaceDestinationSchema";
import type { EngineFact } from "~/game-event/type/EngineFact";

export const SettlementTestUids = {
	owner: 1,
	reward: 2,
	ownerMaterial: 11,
	rewardMaterial: 12,
	ownerArtwork: 21,
	rewardArtwork: 22,
	home: 31,
	cleared: 32,
	remote: 33,
	room2: 34,
	initial: 35,
	room7: 36,
	room4: 37,
	room9: 38,
	empty: 39,
	missingRoom3: 40,
	atmosphere: 51,
	hero: 52,
	quiet: 61,
	ambient: 62,
	night: 63,
	charge: 71,
	run: 81,
	ownerDaytime: 101,
	ownerDaytimeGroup: 102,
	ownerNighttime: 103,
	ownerNighttimeGroup: 104,
	ownerReward: 105,
	ownerRewardGroup: 106,
	rewardDaytime: 111,
	rewardDaytimeGroup: 112,
	rewardNighttime: 113,
	rewardNighttimeGroup: 114,
	rewardReward: 115,
	rewardRewardGroup: 116,
} as const;
const uids = SettlementTestUids;

export const originFn = (runtime: RuntimeSchema.Type) => {
	const space = readSpaceInstanceIdFn({
		spaces: runtime.spaces,
		spaceUid: uids.home,
	});
	if (space === undefined) throw new Error("Expected the initialized settlement home");
	return {
		space,
		position: {
			x: 0,
			y: 0,
		},
	};
};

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
export const tableFn = <Outcome extends OutcomeSchema.Type>(outcome: readonly Outcome[]) => ({
	type: "sequence" as const,
	outcome: [
		...outcome,
	],
});
export const spaceFn = (space: SpaceDestinationSchema.Type) =>
	({
		type: "space",
		space,
	}) satisfies OutcomeSchema.Type;

const conditionsFn = (time: ReturnType<typeof timeConditions>, uid: number, groupUid: number) =>
	[
		...time.conditions,
		{
			uid,
			title: "Reward nearby",
			root: {
				type: "group" as const,
				operator: "and" as const,
				uid: groupUid,
				title: "Reward nearby",
				not: false,
				children: [
					{
						type: "range",
						min: 1,
						not: false,
						query: {
							distance: "far",
							selector: {
								type: "item",
								itemUid: uids.reward,
							},
						},
					},
				],
			},
		},
	] satisfies NonNullable<ItemSchema.Type["conditions"]>;
const ownerConditions = conditionsFn(
	timeConditions({
		daytime: uids.ownerDaytime,
		daytimeRuleSet: uids.ownerDaytimeGroup,
		nighttime: uids.ownerNighttime,
		nighttimeRuleSet: uids.ownerNighttimeGroup,
	}),
	uids.ownerReward,
	uids.ownerRewardGroup,
);
const rewardConditions = conditionsFn(
	timeConditions({
		daytime: uids.rewardDaytime,
		daytimeRuleSet: uids.rewardDaytimeGroup,
		nighttime: uids.rewardNighttime,
		nighttimeRuleSet: uids.rewardNighttimeGroup,
	}),
	uids.rewardReward,
	uids.rewardRewardGroup,
);

export const configFn = (
	outcome: OutcomePlanSchema.Type,
	width = 3,
	counters?: readonly InitialCounterSchema.Type[],
) =>
	GameConfigSchema.parse({
		groups: [],
		counters: [
			{
				uid: uids.charge,
				title: "Charge",
			},
		],
		materials: [
			createTestMaterial(uids.ownerMaterial, uids.ownerArtwork, "Owner"),
			createTestMaterial(uids.rewardMaterial, uids.rewardArtwork, "Reward"),
		],
		atmospheres: [
			{
				lighting: {
					shadowCapacity: 1,
					phases: [],
				},
				uid: uids.atmosphere,
				title: "Default",
			},
		],
		cursors: {},
		resources: {
			hero: uids.hero,
		},
		meta: {
			id: "outcome-settlement",
			title: "Outcomes",
			defaultSpaceSize: {
				width,
				height: 1,
			},
		},
		start: {
			time: 720,
			currentSpaceUid: uids.home,
			initialSpaceUids: [
				uids.home,
			],
		},
		music: {
			playlists: {
				[uids.quiet]: {
					title: "Quiet",
					tracks: [],
				},
				[uids.ambient]: {
					title: "Ambient",
					tracks: [],
				},
				[uids.night]: {
					title: "Night",
					tracks: [],
				},
			},
		},
		items: {
			[uids.owner]: {
				uid: uids.owner,
				title: "Owner",
				ui: "detail",
				trigger: "open",
				counters,
				artwork: {
					scale: 1,
					materialUid: uids.ownerMaterial,
				},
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
			[uids.reward]: {
				uid: uids.reward,
				title: "Reward",
				ui: "detail",
				trigger: "open",
				artwork: {
					scale: 1,
					materialUid: uids.rewardMaterial,
				},
				conditions: rewardConditions,
			},
		},
		spaces: (
			[
				[
					uids.home,
					"home",
				],
				[
					uids.cleared,
					"cleared",
				],
				[
					uids.remote,
					"remote",
				],
				[
					uids.room2,
					"room-2",
				],
				[
					uids.initial,
					"initial",
				],
				[
					uids.room7,
					"room-7",
				],
				[
					uids.room4,
					"room-4",
				],
				[
					uids.room9,
					"room-9",
				],
			] as const
		).map(([uid, title]) => ({
			uid,
			title,
			width,
			height: 1,
			atmosphereUid: uids.atmosphere,
			board: [],
		})),
	});

export const spawnOwnerFx = () =>
	spawnItemFx({
		itemUid: uids.owner,
		spaceUid: uids.home,
		position: {
			x: 0,
			y: 0,
		},
	});

export const settleFx = (outcome: OutcomePlanSchema.Type, ownerItemId: RuntimeIdSchema.Type) =>
	Effect.gen(function* () {
		const current = yield* readRuntimeFx();
		if (current.spaces.length === 0) yield* startFx();
		const config = yield* GameConfigFx;
		const definitions = config.itemById.get(uids.owner);
		if (definitions === undefined) throw new Error("Expected settlement owner definitions");
		return yield* modifyRuntimeFx((runtime) =>
			Effect.gen(function* () {
				const resolved = yield* resolveOutcomeTableFx({
					definitions,
					ownerItemId,
					origin: originFn(runtime),
					outcome,
				});
				const placement = yield* applyOutcomeTableFx({
					outcome: resolved,
					runtime,
				});
				return match(placement)
					.with(
						{
							type: "block",
						},
						() =>
							[
								placement,
								runtime,
								[],
							] as const,
					)
					.otherwise(
						(applied) =>
							[
								placement,
								applied.runtime,
								applied.effects.length === 0
									? []
									: [
											{
												type: "outcome:applied",
												originItemId: ownerItemId,
												effects: applied.effects,
											} satisfies EngineFact,
										],
							] as const,
					);
			}),
		);
	});
