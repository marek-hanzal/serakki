import { timeConditions } from "~test/condition/support/timeConditions";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";

import { createTestMaterial } from "~test/artwork-material/support/createTestMaterial";
import { makeFixedRandomFx } from "~test/support/makeFixedRandomFx";
import { Effect, Random } from "effect";
import { describe, expect, it } from "vitest";

import { useGameFx } from "~test/support/useGameFx";
import { spawnItemFx } from "~test/support/spawnItemFx";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { resolveOutcomeTableFx } from "~/outcome/fx/resolveOutcomeTableFx";

const U = {
	source: 11,
	permit: 12,
	home: 21,
	atmosphere: 31,
	hero: 41,
	artwork: 51,
	material: 61,
	sourceWithoutPermit: 101,
	sourceWithoutSource: 103,
	permitCondition: 105,
	sourceCondition: 107,
	accepted: 201,
	rejected: 202,
} as const;
const missingPermitWhen = {
	type: "range" as const,
	min: 1,
	query: {
		distance: "far" as const,
		selector: {
			type: "item" as const,
			itemUid: U.permit,
		},
	},
};
const sourceExistsWhen = {
	type: "range" as const,
	min: 1,
	query: {
		distance: "self" as const,
		selector: {
			type: "item" as const,
			itemUid: U.source,
		},
	},
};

const definitions = {
	uid: U.source,
	conditions: [
		...timeConditions({
			daytime: 1001,
			daytimeRuleSet: 1002,
			nighttime: 1003,
			nighttimeRuleSet: 1004,
		}).conditions,
		...[
			{
				uid: U.sourceWithoutPermit,
				title: "Source without permit",
				excluded: missingPermitWhen,
			},
			{
				uid: U.sourceWithoutSource,
				title: "Source without source",
				excluded: sourceExistsWhen,
			},
		].map(({ uid, title, excluded }) => ({
			uid,
			title,
			root: {
				type: "group" as const,
				operator: "and" as const,
				uid: uid + 1,
				title,
				not: false,
				children: [
					{
						...sourceExistsWhen,
						not: false,
					},
					{
						...excluded,
						not: true,
					},
				],
			},
		})),
		{
			uid: U.permitCondition,
			title: "Permit nearby",
			root: {
				type: "group" as const,
				operator: "and" as const,
				uid: 106,
				title: "Permit nearby",
				children: [
					{
						...missingPermitWhen,
						not: false,
					},
				],
				not: false,
			},
		},
		{
			uid: U.sourceCondition,
			title: "Source present",
			root: {
				type: "group" as const,
				operator: "and" as const,
				uid: 108,
				title: "Source present",
				children: [
					{
						...sourceExistsWhen,
						not: false,
					},
				],
				not: false,
			},
		},
	],
} satisfies Pick<ItemSchema.Type, "uid" | "conditions">;

const config = GameConfigSchema.parse({
	groups: [],
	counters: [],
	materials: [
		createTestMaterial(U.material, U.artwork),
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
	resources: {
		hero: U.hero,
	},
	meta: {
		id: "game:outcome-test",
		title: "Drop test",
		defaultSpaceSize: {
			width: 10,
			height: 10,
		},
	},
	start: {
		time: 720,
		currentSpaceUid: U.home,
		initialSpaceUids: [
			U.home,
		],
	},
	items: {
		[U.permit]: {
			ui: "detail",
			trigger: "open",
			...timeConditions({
				daytime: 1011,
				daytimeRuleSet: 1012,
				nighttime: 1013,
				nighttimeRuleSet: 1014,
			}),
			uid: U.permit,
			title: "Permit",
			artwork: {
				scale: 0.8,
				materialUid: U.material,
			},
		},
		[U.source]: {
			ui: "detail",
			trigger: "open",
			...definitions,
			uid: U.source,
			title: "Source",
			description: "A outcome origin.",
			artwork: {
				scale: 0.8,
				materialUid: U.material,
			},
		},
	},
	spaces: [
		{
			uid: U.home,
			title: "Home",
			width: 10,
			height: 10,
			atmosphereUid: U.atmosphere,
			board: [],
		},
	],
});

const createOriginFx = () => {
	return spawnItemFx({
		itemUid: U.source,
		spaceUid: U.home,
		position: {
			x: 5,
			y: 5,
		},
	});
};

describe("Item Outcome admission", () => {
	it("resolves positive and negated facts inside one availability Condition", () => {
		const result = Effect.runSync(
			Effect.gen(function* () {
				const origin = yield* createOriginFx();
				const accepted = yield* resolveOutcomeTableFx({
					definitions: definitions,
					outcome: {
						type: "sequence",
						outcome: [
							{
								subject: "item" as const,
								type: "item",
								itemUid: U.accepted,
								placement: "drop",
								quantity: {
									min: 1,
									max: 1,
								},
								available: U.sourceWithoutPermit,
							},
						],
					},
					origin: {
						space: origin.location.space,
						position: origin.location.position,
					},
				});
				const rejected = yield* resolveOutcomeTableFx({
					definitions: definitions,
					outcome: {
						type: "sequence",
						outcome: [
							{
								subject: "item" as const,
								type: "item",
								itemUid: U.rejected,
								placement: "drop",
								quantity: {
									min: 1,
									max: 1,
								},
								available: U.sourceWithoutSource,
							},
						],
					},
					origin: {
						space: origin.location.space,
						position: origin.location.position,
					},
				});

				return {
					accepted: accepted.outcome[0],
					rejected: rejected.outcome[0],
				};
			}).pipe(
				useGameFx({
					config,
				}),
			),
		);

		expect(result).toEqual({
			accepted: {
				type: "item",
				itemUid: U.accepted,
				placement: "drop",
				quantity: 1,
			},
			rejected: undefined,
		});
	});

	it("evaluates rules before quantity and does not consume random input for rejected drops", () => {
		const result = Effect.runSync(
			Effect.gen(function* () {
				const origin = yield* createOriginFx();
				const rejected = yield* resolveOutcomeTableFx({
					definitions: definitions,
					outcome: {
						type: "sequence",
						outcome: [
							{
								subject: "item" as const,
								type: "item",
								itemUid: U.rejected,
								placement: "drop",
								quantity: {
									min: 2,
									max: 4,
								},
								available: U.permitCondition,
							},
						],
					},
					origin: {
						space: origin.location.space,
						position: origin.location.position,
					},
				});
				const accepted = yield* resolveOutcomeTableFx({
					definitions: definitions,
					outcome: {
						type: "sequence",
						outcome: [
							{
								subject: "item" as const,
								type: "item",
								itemUid: U.accepted,
								placement: "random",
								quantity: {
									min: 2,
									max: 4,
								},
							},
						],
					},
					origin: {
						space: origin.location.space,
						position: origin.location.position,
					},
				});

				return {
					accepted: accepted.outcome[0],
					rejected: rejected.outcome[0],
				};
			}).pipe(
				Effect.provideServiceEffect(
					Random.Random,
					makeFixedRandomFx([
						0,
						0.75,
					]),
				),
				useGameFx({
					config,
				}),
			),
		);

		expect(result).toEqual({
			accepted: {
				type: "item",
				itemUid: U.accepted,
				placement: "random",
				quantity: 2,
			},
			rejected: undefined,
		});
	});
});
