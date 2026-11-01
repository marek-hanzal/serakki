import type { CounterSchema } from "~/counter/schema/CounterSchema";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import {
	constantConditions,
	constantLineConditions,
	constantOutcomeConditions,
} from "~test/condition/support/constantConditions";
import { startFx } from "~/game-start/fx/startFx";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { createTestMaterial } from "~test/artwork-material/support/createTestMaterial";
import { Effect } from "effect";
import { match } from "ts-pattern";
import { spawnItemFx } from "~test/support/spawnItemFx";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { modifyRuntimeFx } from "~/game-runtime/fx/modifyRuntimeFx";
import { resolveOutcomeTableFx } from "~/outcome/fx/resolveOutcomeTableFx";
import { applyOutcomeTableFx } from "~/outcome/fx/applyOutcomeTableFx";
import { OutcomeTableSchema } from "~/outcome/schema/OutcomeTableSchema";
import type { OutcomeSchema } from "~/outcome/schema/OutcomeSchema";
import type { SpaceDestinationSchema } from "~/space/schema/SpaceDestinationSchema";
import type { EngineFact } from "~/game-event/type/EngineFact";

export const origin = {
	scope: "board" as const,
	space: readSpaceInstanceIdFn({
		spaceUid: "home",
	}),
	position: {
		x: 0,
		y: 0,
	},
};
export const itemOutcome = {
	subject: "item" as const,
	type: "item",
	itemUid: "reward",
	quantity: {
		min: 1,
		max: 1,
	},
	placement: "drop",
	...constantOutcomeConditions,
} as const;
export const tableFn = (outcome: readonly OutcomeSchema.Type[]) =>
	OutcomeTableSchema.parse([
		{
			weight: 1,
			...constantOutcomeConditions,
			roll: [
				{
					type: "guaranteed",
					outcome,
				},
			],
		},
	]);
export const spaceFn = (space: SpaceDestinationSchema.Type): OutcomeSchema.Type => ({
	type: "space",
	space,
	...constantOutcomeConditions,
});
const definitionFn = (id: string) => ({
	ui: "simple-production",
	trigger: "open",
	...constantConditions,
	uid: id,
	progress: "default",
	title: id,
	artwork: {
		scale: 1,
		materialUid: id,
	},
	lines: [],
});
const definitions = {
	uid: "owner",
	ruleSets: [
		...constantConditions.ruleSets,
		{
			uid: "ruleset:reward",
			title: "Reward nearby",
			rules: [
				{
					type: "exists",
					not: false,
					query: {
						distance: "far",
						selector: {
							type: "item",
							itemUid: "reward",
						},
					},
				},
			],
		},
	],
	conditions: [
		...constantConditions.conditions,
		{
			uid: "condition:reward",
			title: "Reward nearby",
			ruleSets: [
				{
					ruleSetUid: "ruleset:reward",
					not: false,
				},
			],
		},
	],
} satisfies Pick<ItemSchema.Type, "uid" | "ruleSets" | "conditions">;

const localLogic = {
	ruleSets: [
		...constantConditions.ruleSets,
		{
			uid: "ruleset:reward",
			title: "Reward nearby",
			rules: [
				{
					type: "exists",
					not: false,
					query: {
						distance: "far",
						selector: {
							type: "item",
							itemUid: "reward",
						},
					},
				},
			],
		},
	],
	conditions: [
		...constantConditions.conditions,
		{
			uid: "condition:reward",
			title: "Reward nearby",
			ruleSets: [
				{
					ruleSetUid: "ruleset:reward",
					not: false,
				},
			],
		},
	],
} satisfies Pick<ItemSchema.Type, "ruleSets" | "conditions">;

export const configFn = (
	outcome: OutcomeTableSchema.Type,
	width = 3,
	counters?: readonly CounterSchema.Type[],
) =>
	GameConfigSchema.parse({
		materials: [
			"owner",
			"reward",
		].map((uid) => createTestMaterial(uid, uid)),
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
			hero: "hero",
		},
		meta: {
			id: "outcome-settlement",
			title: "Outcomes",
			board: {
				width,
				height: 1,
			},
		},
		start: {
			time: 720,
			currentSpaceUid: "home",
			initialSpaceUids: [
				"home",
			],
		},
		music: {
			playlist: [],
			playlists: {
				ambient: {
					title: "Ambient",
					tracks: [],
				},
				night: {
					title: "Night",
					tracks: [],
				},
			},
		},
		items: {
			owner: {
				counters,
				...constantConditions,
				...definitionFn("owner"),
				lines: [
					{
						...constantLineConditions,
						uid: "run",
						title: "Run",
						description: "Run",
						enable: "condition:always",
						input: [],
						outcome,
					},
				],
				production: {
					maxQueueSize: 1,
					lines: [
						{
							uid: "run",
							lineUid: "run",
							runtimeMs: 0,
							default: true,
							ui: "default",
							show: "condition:always",
							hide: "condition:never",
						},
					],
				},

				...localLogic,
			},
			reward: {
				...constantConditions,
				...definitionFn("reward"),

				...localLogic,
			},
		},
		spaces: [
			{
				uid: "home",
				title: "home",
				width: width,
				height: 1,
				atmosphereUid: "atmosphere:default",
				board: [],
			},
			{
				uid: "cleared",
				title: "cleared",
				width: width,
				height: 1,
				atmosphereUid: "atmosphere:default",
				board: [],
			},
			{
				uid: "remote",
				title: "remote",
				width: width,
				height: 1,
				atmosphereUid: "atmosphere:default",
				board: [],
			},
			{
				uid: "room-2",
				title: "room-2",
				width: width,
				height: 1,
				atmosphereUid: "atmosphere:default",
				board: [],
			},
			{
				uid: "initial",
				title: "initial",
				width: width,
				height: 1,
				atmosphereUid: "atmosphere:default",
				board: [],
			},
			{
				uid: "room-7",
				title: "room-7",
				width: width,
				height: 1,
				atmosphereUid: "atmosphere:default",
				board: [],
			},
			{
				uid: "room-4",
				title: "room-4",
				width: width,
				height: 1,
				atmosphereUid: "atmosphere:default",
				board: [],
			},
			{
				uid: "room-9",
				title: "room-9",
				width: width,
				height: 1,
				atmosphereUid: "atmosphere:default",
				board: [],
			},
		],
	});
export const spawnOwnerFx = () =>
	spawnItemFx({
		id: "owner-live",
		itemUid: "owner",
		location: origin,
	});

export const settleFx = (outcome: OutcomeTableSchema.Type) =>
	Effect.gen(function* () {
		const current = yield* readRuntimeFx();
		if (!Object.hasOwn(current.spaceUidByInstance, current.currentSpace)) yield* startFx();
		return yield* modifyRuntimeFx((runtime) =>
			Effect.gen(function* () {
				const resolved = yield* resolveOutcomeTableFx({
					definitions: definitions,
					ownerItemId: "owner-live",
					origin,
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
												originItemId: "owner-live",
												effects: applied.effects,
											} satisfies EngineFact,
										],
							] as const,
					);
			}),
		);
	});
