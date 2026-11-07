import { timeConditions } from "~test/condition/support/timeConditions";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";

import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { createTestMaterial } from "~test/artwork-material/support/createTestMaterial";
import { makeFixedRandomFx } from "~test/support/makeFixedRandomFx";
import { Effect, Random } from "effect";
import { describe, expect, it } from "vitest";

import { useGameFx } from "~test/support/useGameFx";
import { spawnItemFx } from "~test/support/spawnItemFx";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { resolveOutcomeTableFx } from "~/outcome/fx/resolveOutcomeTableFx";

const missingPermitWhen = {
	type: "range" as const,
	min: 1,
	query: {
		distance: "far" as const,
		selector: {
			type: "item" as const,
			itemUid: "permit",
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
			itemUid: "source",
		},
	},
};

const definitions = {
	uid: "source",
	conditions: [
		...timeConditions.conditions,
		...[
			{
				uid: "condition:source-without-permit",
				excluded: missingPermitWhen,
			},
			{
				uid: "condition:source-without-source",
				excluded: sourceExistsWhen,
			},
		].map(({ uid, excluded }) => ({
			uid,
			title: uid,
			root: {
				type: "group" as const,
				operator: "and" as const,
				uid: `group:${uid}`,
				title: uid,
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
			uid: "condition:permit",
			title: "Permit nearby",
			root: {
				type: "group" as const,
				operator: "and" as const,
				uid: "ruleset:permit",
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
			uid: "condition:source",
			title: "Source present",
			root: {
				type: "group" as const,
				operator: "and" as const,
				uid: "ruleset:source",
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
	materials: [
		"artwork:source",
	].map((uid) => createTestMaterial(uid, uid)),
	atmospheres: [
		{
			lighting: {
				shadowCapacity: 1,
				frames: [],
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
		id: "game:outcome-test",
		title: "Drop test",
		defaultSpaceSize: {
			width: 10,
			height: 10,
		},
	},
	start: {
		time: 720,
		currentSpaceUid: "home",
		initialSpaceUids: [
			"home",
		],
	},
	items: {
		permit: {
			ui: "simple-production",
			trigger: "open",
			...timeConditions,
			uid: "permit",
			title: "Permit",
			progress: "default",
			artwork: {
				scale: 0.8,
				materialUid: "artwork:source",
			},
		},
		source: {
			ui: "simple-production",
			trigger: "open",
			...timeConditions,
			uid: "source",
			progress: "default",
			title: "Source",
			description: "A outcome origin.",
			artwork: {
				scale: 0.8,
				materialUid: "artwork:source",
			},
		},
	},
	spaces: [
		{
			uid: "home",
			title: "home",
			width: 10,
			height: 10,
			atmosphereUid: "atmosphere:default",
			board: [],
		},
	],
});

const createOriginFx = () => {
	return spawnItemFx({
		id: "origin",
		itemUid: "source",
		location: {
			scope: "board",
			space: readSpaceInstanceIdFn({
				spaceUid: "home",
			}),
			position: {
				x: 5,
				y: 5,
			},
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
								itemUid: "item:accepted",
								placement: "drop",
								quantity: {
									min: 1,
									max: 1,
								},
								available: "condition:source-without-permit",
							},
						],
					},
					origin: {
						scope: "board",
						space: readSpaceInstanceIdFn({
							spaceUid: "home",
						}),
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
								itemUid: "item:rejected",
								placement: "drop",
								quantity: {
									min: 1,
									max: 1,
								},
								available: "condition:source-without-source",
							},
						],
					},
					origin: {
						scope: "board",
						space: readSpaceInstanceIdFn({
							spaceUid: "home",
						}),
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
				itemUid: "item:accepted",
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
								itemUid: "item:rejected",
								placement: "drop",
								quantity: {
									min: 2,
									max: 4,
								},
								available: "condition:permit",
							},
						],
					},
					origin: {
						scope: "board",
						space: readSpaceInstanceIdFn({
							spaceUid: "home",
						}),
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
								itemUid: "item:accepted",
								placement: "random",
								quantity: {
									min: 2,
									max: 4,
								},
							},
						],
					},
					origin: {
						scope: "board",
						space: readSpaceInstanceIdFn({
							spaceUid: "home",
						}),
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
				itemUid: "item:accepted",
				placement: "random",
				quantity: 2,
			},
			rejected: undefined,
		});
	});
});
