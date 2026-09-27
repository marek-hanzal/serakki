import { Effect, Random } from "effect";
import { expect, it } from "vitest";
import { useGameFx } from "~test/support/useGameFx";
import { makeFixedRandomFx } from "~test/support/makeFixedRandomFx";
import { advanceRuntimeElapsedFx } from "~/game-tick/fx/advanceRuntimeElapsedFx";
import { enqueueLineFx } from "~/production-job/fx/enqueueLineFx";
import {
	createConfigFn,
	spawnFx,
	validateFx,
	readFx,
	saveFx,
	applyFx,
} from "./MoveOutcome.transport.test/fixture";

it("completes a queued Move as a no-op when its only receiver destination is full", () => {
	const result = Effect.runSync(
		Effect.gen(function* () {
			yield* validateFx;
			yield* spawnFx("moving", "owner", 0);
			yield* spawnFx("receiver", "portal", 1);
			for (const x of [
				0,
				1,
			])
				yield* spawnFx(`blocker-${x}`, "reward", x, 1);
			yield* enqueueLineFx({
				ownerItemId: "moving",
				lineUid: "run",
			});
			const before = yield* readFx;
			yield* advanceRuntimeElapsedFx({
				elapsedMs: 100,
			});
			return {
				before,
				after: yield* readFx,
				saved: yield* saveFx,
			};
		}).pipe(
			useGameFx({
				config: createConfigFn(1, 2),
			}),
			Random.withSeed("only-full-portal"),
		),
	);
	expect(result.before.runtime.jobQueue).toHaveLength(1);
	expect(result.after.runtime.jobs).toEqual([]);
	expect(result.after.runtime.jobQueue).toEqual([]);
	expect(result.after.runtime.items).toEqual(result.before.runtime.items);
	expect(result.saved.items.find((item) => item.id === "moving")?.location).toMatchObject({
		scope: "board",
		space: 0,
		position: {
			x: 0,
			y: 0,
		},
	});
	expect(result.after.events.filter((event) => event.type === "job:completed")).toHaveLength(1);
	expect(
		result.after.events.some(
			(event) => event.type === "item:moved" || event.type === "item:merged",
		),
	).toBe(false);
});
it("tries an empty cell after drawing a receiver whose transport destination is full", () => {
	const result = Effect.runSync(
		Effect.gen(function* () {
			yield* validateFx;
			yield* spawnFx("moving", "owner", 1);
			yield* spawnFx("receiver", "portal", 0);
			for (const x of [
				0,
				1,
				2,
			])
				yield* spawnFx(`blocker-${x}`, "reward", x, 1);
			const before = yield* readFx;
			yield* applyFx;
			return {
				before,
				after: yield* readFx,
				saved: yield* saveFx,
			};
		}).pipe(
			useGameFx({
				config: createConfigFn(),
			}),
			Effect.provideServiceEffect(
				Random.Random,
				makeFixedRandomFx([
					0,
				]),
			),
		),
	);
	expect(result.saved.items.find((item) => item.id === "moving")?.location).toMatchObject({
		scope: "board",
		space: 0,
		position: {
			x: 2,
			y: 0,
		},
	});
	expect(result.after.runtime.items.find((item) => item.id === "receiver")).toBe(
		result.before.runtime.items.find((item) => item.id === "receiver"),
	);
	expect(result.after.events.map((event) => event.type)).toEqual([
		"item:moved",
		"item:placed",
	]);
});
it("abandons provisional Inventory initialization when its template leaves no transport cell", () => {
	const config = createConfigFn({
		type: "inventory",
		templateUid: "room",
	});
	config.templates![0].board = [
		{
			itemUid: "reward",
			x: 0,
			y: 0,
		},
		{
			itemUid: "reward",
			x: 1,
			y: 0,
		},
	];
	const result = Effect.runSync(
		Effect.gen(function* () {
			yield* validateFx;
			yield* spawnFx("moving", "owner", 1);
			yield* spawnFx("receiver", "portal", 0);
			const before = yield* readFx;
			yield* applyFx;
			return {
				before,
				after: yield* readFx,
				saved: yield* saveFx,
			};
		}).pipe(
			useGameFx({
				config,
			}),
			Effect.provideServiceEffect(
				Random.Random,
				makeFixedRandomFx([
					0,
				]),
			),
		),
	);
	expect(result.saved.items).toHaveLength(2);
	expect(result.saved.templateUidBySpace).toEqual({});
	expect(result.after.runtime.items.find((item) => item.id === "receiver")).toBe(
		result.before.runtime.items.find((item) => item.id === "receiver"),
	);
	expect(result.saved.items.find((item) => item.id === "moving")?.location).toMatchObject({
		scope: "board",
		space: 0,
		position: {
			x: 2,
			y: 0,
		},
	});
	expect(result.after.events.map((event) => event.type)).toEqual([
		"item:moved",
		"item:placed",
	]);
});
