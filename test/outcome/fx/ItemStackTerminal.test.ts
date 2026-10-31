import { readItemLineUseUidFn } from "~/item-definition/fn/readItemLineUseUidFn";
import {
	constantLineConditions,
	constantOutcomeConditions,
} from "~test/condition/support/constantConditions";
import { Effect } from "effect";
import { expect, it } from "vitest";

import { useGameFx } from "~test/support/useGameFx";
import { spawnItemFx } from "~test/support/spawnItemFx";
import { runTickRuntimeByFx } from "~test/game-tick/support/runTickRuntimeByFx";
import { createJobTestConfig } from "~test/production-job/support/jobTestConfig";
import {
	boardFn,
	configFn,
	originalStateFn,
	stateFn,
	mergeFx,
	activeFx,
} from "~test/item-merge/fx/ItemStack.lifecycle.test/fixture";
import { tableFn } from "./OutcomeSettlement.test/fixture";
import { CommittedTransitionsFx } from "~/game-runtime/context/CommittedTransitionsFx";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import { LineSchema } from "~/production-line/schema/LineSchema";

it("terminal Item then Stack keeps the outgoing Board cell until transformation and retains its exhausted lifetime", () => {
	const config = configFn();
	config.spaces = config.spaces.map((space) => ({
		...space,
		width: 2,
		height: 1,
	}));
	config.items.target.lines = [
		LineSchema.parse({
			...constantLineConditions,
			uid: "expiry-stack",
			title: "Expiry",
			input: [],
			outcome: tableFn([
				{
					type: "item",
					itemUid: "output:a",
					placement: "drop",
					quantity: {
						min: 1,
						max: 1,
					},
					...constantOutcomeConditions,
				},
				{
					type: "stack",
					itemUid: "result",
					...constantOutcomeConditions,
				},
			]),
		}),
	];
	config.items.target.production = undefined;
	config.items.target.lifetime!.lines = [
		{
			lineUid: "expiry-stack",
			weight: 1,
		},
	];
	const state = originalStateFn();
	state.defaultProductionByOwnerItemId = {};
	state.items = state.items.filter(({ id }) => id !== "food");
	state.items[0].schedule = {
		remainingDurationMs: 100,
		remainingIntervalMs: 300,
		pulseSequence: 4,
	};
	const result = Effect.runSync(
		Effect.gen(function* () {
			yield* runTickRuntimeByFx({
				elapsedMs: 100,
			});
			const awaiting = yield* readRuntimeFx();
			expect(awaiting.jobs).toEqual([]);
			expect(awaiting.items.find(({ id }) => id === "original")?.location.scope).toBe(
				"stack",
			);
			return yield* (yield* CommittedTransitionsFx).read;
		}).pipe(
			useGameFx({
				config,
				state,
			}),
		),
	);
	const top = result.runtime.items.find(({ item }) => item.uid === "result");
	expect(top?.location).toEqual(boardFn(1));
	expect(result.runtime.items.find(({ item }) => item.uid === "output:a")?.location).toEqual(
		boardFn(0),
	);
	expect(result.runtime.items.find(({ id }) => id === "original")).toMatchObject({
		location: {
			scope: "stack",
			ownerItemId: top?.id,
		},
		schedule: {
			remainingDurationMs: 0,
		},
	});
	expect(result.runtime.jobs).toEqual([]);
});

it("Restore preserves an exhausted predecessor without replaying its one-shot Lifetime", () => {
	const config = configFn();
	const state = originalStateFn();
	state.items[1].schedule = {
		remainingDurationMs: 0,
		remainingIntervalMs: 300,
		pulseSequence: 4,
	};
	const result = Effect.runSync(
		Effect.gen(function* () {
			yield* mergeFx("food", "original");
			const asleep = yield* readRuntimeFx();
			const top = yield* activeFx("result");
			yield* spawnItemFx({
				id: "antidote",
				itemUid: "blocker",
				location: boardFn(0),
			});
			yield* mergeFx("antidote", top.id);
			yield* runTickRuntimeByFx({
				elapsedMs: 100,
			});
			return {
				asleep,
				after: yield* readRuntimeFx(),
			};
		}).pipe(
			useGameFx({
				config,
				state,
			}),
		),
	);
	expect(
		result.asleep.items.find(({ id }) => id === "original")?.schedule?.remainingDurationMs,
	).toBe(0);
	expect(result.after.items.map(({ id }) => id)).toEqual([
		"original",
	]);
	expect(result.after.items[0]).toMatchObject({
		location: boardFn(1),
		remainingUnits: 2,
		mergeSequence: 5,
		schedule: {
			remainingDurationMs: 0,
		},
	});
	expect(result.after.jobs).toEqual([]);
});

it("reserved top expiry aborts its parent Job and restores the exact different-definition predecessor onto Board once", () => {
	const config = createJobTestConfig();
	config.items.tool.lifetime = {
		durationMs: 100,
		lines: [],
	};
	config.items.tool.lines = [
		LineSchema.parse({
			...constantLineConditions,
			uid: "tool-expiry",
			title: "Expiry",
			input: [],
			outcome: tableFn([
				{
					type: "restore",
					...constantOutcomeConditions,
				},
			]),
		}),
	];
	config.items.tool.production = undefined;
	config.items.tool.lifetime!.lines = [
		{
			lineUid: "tool-expiry",
			weight: 1,
		},
	];
	config.items.water.units = {
		amount: 4,
		lines: [],
	};
	config.items.water.lifetime = {
		durationMs: 800,
		lines: [],
	};
	const state = stateFn([
		{
			id: "parent",
			itemUid: "forge",
			location: boardFn(1),
		},
		{
			id: "reserved-top",
			itemUid: "tool",
			location: {
				scope: "reserved",
				jobId: "job:parent",
				inputIndex: 1,
			},
			schedule: {
				remainingDurationMs: 100,
			},
		},
		{
			id: "predecessor",
			itemUid: "water",
			location: {
				scope: "stack",
				ownerItemId: "reserved-top",
			},
			remainingUnits: 2,
			schedule: {
				remainingDurationMs: 600,
			},
		},
		...Array.from(
			{
				length: 3,
			},
			(_, index) => ({
				id: `committed:${index}`,
				itemUid: "water",
				location: {
					scope: "job" as const,
					jobId: "job:parent",
					inputIndex: 0,
				},
				schedule: {
					remainingDurationMs: 600,
				},
			}),
		),
	]);
	state.jobs = [
		{
			id: "job:parent",
			ownerItemId: "parent",
			lineUid: "line:forge:run",
			executionUid: readItemLineUseUidFn({
				type: "production",
				uid: "line:forge:run",
			}),
			durationMs: 1_000,
			remainingMs: 500,
		},
	];
	const transition = Effect.runSync(
		Effect.gen(function* () {
			yield* runTickRuntimeByFx({
				elapsedMs: 100,
			});
			return yield* (yield* CommittedTransitionsFx).read;
		}).pipe(
			useGameFx({
				config,
				state,
			}),
		),
	);
	expect(transition.runtime.jobs).toEqual([]);
	expect(transition.runtime.items.map(({ id }) => id).sort()).toEqual([
		"parent",
		"predecessor",
	]);
	expect(transition.runtime.items.find(({ id }) => id === "predecessor")).toMatchObject({
		item: {
			uid: "water",
		},
		remainingUnits: 2,
		schedule: {
			remainingDurationMs: 600,
		},
		location: {
			scope: "board",
			space: boardFn(0).space,
		},
	});
	expect(transition.events.filter((event) => event.type === "job:aborted")).toEqual([
		expect.objectContaining({
			jobId: "job:parent",
		}),
	]);
	expect(transition.events.some((event) => event.type === "job:completed")).toBe(false);
});
