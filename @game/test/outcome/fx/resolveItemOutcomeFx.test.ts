import type { z } from "zod";
import { timeConditions } from "~test/condition/support/timeConditions";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import { createTestMaterial } from "~test/artwork-material/support/createTestMaterial";
import { Effect } from "effect";
import { expect, it } from "vitest";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { createEngineFixtureFx } from "~test/engine-worker/support/createEngineFixtureFx";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { ItemOutcomeSchema } from "~/outcome/schema/ItemOutcomeSchema";
import type { OutcomeSchema } from "~/outcome/schema/OutcomeSchema";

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

const dropFn = (available: number | undefined, quantity = 1) =>
	({
		type: "item",
		subject: "item",
		itemUid: U.accepted,
		quantity: {
			min: quantity,
			max: quantity,
		},
		placement: "drop",
		available,
	}) satisfies z.infer<typeof ItemOutcomeSchema>;
const authoredFn = (outcomes: OutcomeSchema.Type[]) => {
	const current = structuredClone(config);
	current.spaces[0].board = [
		{
			itemUid: U.source,
			x: 5,
			y: 5,
		},
	];
	current.items[U.accepted] = {
		...current.items[U.permit],
		uid: U.accepted,
		conditions: [],
	};
	current.items[U.source].production = {
		lines: [
			{
				uid: 501,
				title: "Gate",
				runtimeMs: 0,
				input: [],
				ui: "default",
				outcome: {
					type: "sequence",
					outcome: outcomes,
				},
			},
		],
	};
	return current;
};
it("resolves positive and negated facts inside one availability Condition", async () => {
	await Effect.runPromise(
		Effect.scoped(
			Effect.gen(function* () {
				const engine = yield* createEngineFixtureFx({
					config: prepareGameConfigFn(
						authoredFn([
							dropFn(U.sourceWithoutPermit),
							{
								...dropFn(U.sourceWithoutSource),
								itemUid: U.rejected,
							},
						]),
					),
				});
				expect(
					engine.commandFn({
						op: "game.start",
						payload: {},
					}).outcome.kind,
				).toBe("ok");
				const initial = engine.readCheckpointFn();
				const owner = initial.state.items.find(({ itemUid }) => itemUid === U.source);
				if (owner === undefined) throw new Error("Gate fixture lost its source.");
				expect(
					engine.commandFn({
						op: "production.start",
						payload: {
							origin: {
								kind: "tool",
							},
							ownerItemId: owner.id,
							productionUid: 501,
						},
					}).outcome.kind,
				).toBe("ok");
				expect(
					engine.commandFn({
						op: "simulation.advance",
						payload: {
							steps: 1,
						},
					}).outcome.kind,
				).toBe("ok");
				const final = engine.readCheckpointFn();
				expect(
					final.state.items.filter(({ itemUid }) => itemUid === U.accepted),
				).toHaveLength(1);
				expect(final.state.items.some(({ itemUid }) => itemUid === U.rejected)).toBe(false);
				expect(final.random).toEqual(initial.random);
				expect(final.state.jobs).toEqual([]);
			}),
		),
	);
});
it("evaluates rules before quantity and does not consume random input for rejected drops", async () => {
	await Effect.runPromise(
		Effect.scoped(
			Effect.gen(function* () {
				const accepted = ItemOutcomeSchema.parse({
					...dropFn(undefined),
					quantity: {
						min: 2,
						max: 4,
					},
					placement: "random",
				});
				const rejected = ItemOutcomeSchema.parse({
					...accepted,
					itemUid: U.rejected,
					available: U.permitCondition,
				});
				const results = [];
				for (const outcomes of [
					[
						rejected,
						accepted,
					],
					[
						accepted,
					],
				]) {
					const engine = yield* createEngineFixtureFx({
						config: prepareGameConfigFn(authoredFn(outcomes)),
					});
					expect(
						engine.commandFn({
							op: "game.start",
							payload: {},
						}).outcome.kind,
					).toBe("ok");
					const owner = engine
						.readCheckpointFn()
						.state.items.find(({ itemUid }) => itemUid === U.source);
					if (owner === undefined) throw new Error("Gate fixture lost its source.");
					expect(
						engine.commandFn({
							op: "production.start",
							payload: {
								origin: {
									kind: "tool",
								},
								ownerItemId: owner.id,
								productionUid: 501,
							},
						}).outcome.kind,
					).toBe("ok");
					expect(
						engine.commandFn({
							op: "simulation.advance",
							payload: {
								steps: 1,
							},
						}).outcome.kind,
					).toBe("ok");
					const final = engine.readCheckpointFn();
					expect(
						final.state.items.filter(({ itemUid }) => itemUid === U.accepted),
					).toHaveLength(2);
					expect(final.state.items.some(({ itemUid }) => itemUid === U.rejected)).toBe(
						false,
					);
					results.push(final);
				}
				expect(results[0]).toEqual(results[1]);
			}),
		),
	);
});
