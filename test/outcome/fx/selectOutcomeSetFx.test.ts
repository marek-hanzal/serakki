import { makeFixedRandomFx } from "~test/support/makeFixedRandomFx";
import { Effect, Random } from "effect";
import { describe, expect, it } from "vitest";

import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { useGameFx } from "~test/support/useGameFx";
import type { WeightedOutcomeSchema } from "~/outcome/schema/WeightedOutcomeSchema";
import { selectOutcomeSetFx } from "~/outcome/fx/selectOutcomeSetFx";

const origin = {
	space: 101,
	position: {
		x: 0,
		y: 0,
	},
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
			uid: 31,
			title: "Default",
		},
	],
	cursors: {},
	resources: {
		hero: 41,
	},
	meta: {
		id: "game:set-test",
		title: "Set test",
		defaultSpaceSize: {
			width: 1,
			height: 1,
		},
	},
	start: {
		time: 720,
		currentSpaceUid: 21,
		initialSpaceUids: [
			21,
		],
	},
	items: {},
	spaces: [
		{
			uid: 21,
			title: "home",
			width: 1,
			height: 1,
			atmosphereUid: 31,
			board: [],
		},
	],
});

const createSet = (itemId: number, weight = 1): WeightedOutcomeSchema.Type => {
	return {
		type: "roll",
		weight,
		roll: [
			{
				chance: 1,
				outcome: [
					{
						subject: "item" as const,
						type: "item",
						itemUid: itemId,
						quantity: {
							min: 1,
							max: 1,
						},
						placement: "drop",
					},
				],
			},
		],
	};
};

describe("selectOutcomeSetFx", () => {
	it("selects a candidate from the middle cumulative weight range", () => {
		const first = createSet(111, 1);
		const middle = createSet(112, 2);
		const last = createSet(113, 1);
		const result = Effect.runSync(
			selectOutcomeSetFx({
				definitions: {
					uid: 11,
					conditions: [],
				},
				origin,
				set: [
					first,
					middle,
					last,
				],
			}).pipe(
				useGameFx({
					config,
				}),
				Effect.provideServiceEffect(
					Random.Random,
					makeFixedRandomFx([
						0.7,
					]),
				),
			),
		);

		expect(result).toBe(middle);
	});
});
