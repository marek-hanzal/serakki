import assert from "node:assert/strict";
import { test } from "node:test";
import { Effect } from "effect";
import type { z } from "zod";
import type { StateItemSchema } from "~/game-persistence/schema/StateItemSchema";
import { EngineBenchmarkUids } from "~benchmark/constant/EngineBenchmarkUids";
import { validateEngineBenchmarkActivityFx } from "~benchmark/fx/validateEngineBenchmarkActivityFx";

const itemFn = (id: number, x: number, counterValue: number): z.infer<typeof StateItemSchema> => ({
	id,
	revision: id + 1,
	itemUid: 1,
	location: {
		space: 1,
		position: {
			x,
			y: 0,
		},
	},
	counters: {
		[EngineBenchmarkUids.counters.hits]: {
			min: 0,
			value: counterValue,
		},
		[EngineBenchmarkUids.counters.contacts]: {
			min: 0,
			value: counterValue,
		},
	},
});

const start = {
	items: [
		itemFn(2, 0, 0),
	],
	jobs: [
		{
			id: 4,
			ownerItemId: 2,
			productionUid: 2,
			durationMs: 100,
			remainingMs: 100,
		},
	],
};
const completed = {
	items: [
		itemFn(2, 0, 1),
	],
	jobs: [],
};
const renewed = {
	items: [
		itemFn(5, 1, 0),
	],
	jobs: [],
};

test("witnesses a Move before its Item is renewed between census checkpoints", async () => {
	const moved = {
		items: [
			itemFn(2, 1, 1),
		],
		jobs: [],
	};
	const ticks = [
		completed,
		moved,
	];
	let step = 0;
	await Effect.runPromise(
		validateEngineBenchmarkActivityFx(start, 50, () => ticks[step++] ?? renewed),
	);
	assert.equal(step, 2);
});

test("requires the same Item ID to witness a Move", async () => {
	let step = 0;
	await assert.rejects(
		Effect.runPromise(
			validateEngineBenchmarkActivityFx(start, 50, () => (step++ === 0 ? completed : renewed)),
		),
		/Inactive item moved in measured half/,
	);
	assert.equal(step, 50);
});
