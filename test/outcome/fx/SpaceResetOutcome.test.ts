import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import type { IdSchema } from "~/game-value/schema/IdSchema";

import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { Effect, Result } from "effect";
import { expect, it } from "vitest";
import { startTestConfig, StartTestUids as U } from "~test/game-start/support/startTestConfig";
import { useGameFx } from "~test/support/useGameFx";
import { startFx } from "~/game-start/fx/startFx";
import { modifyRuntimeFx } from "~/game-runtime/fx/modifyRuntimeFx";
import { RuntimeStoreFx } from "~/game-runtime/context/RuntimeStoreFx";
import { resolveSpaceInstanceFx } from "~/space/fx/resolveSpaceInstanceFx";
import { applyOutcomeTableFx } from "~/outcome/fx/applyOutcomeTableFx";
import { resolveOutcomeTableFx } from "~/outcome/fx/resolveOutcomeTableFx";
import { OutcomePlanSchema } from "~/outcome/schema/OutcomePlanSchema";
import type { OutcomeSchema } from "~/outcome/schema/OutcomeSchema";

const nextSpaceUid = 26;
const spaceIdFn = (runtime: Pick<RuntimeSchema.Type, "spaces">, spaceUid: IdSchema.Type) => {
	const space = readSpaceInstanceIdFn({
		spaces: runtime.spaces,
		spaceUid,
	});
	if (space === undefined) throw new Error("Expected an initialized test Board");
	return space;
};
const config = {
	...startTestConfig,
	spaces: [
		...startTestConfig.spaces!.map((space) =>
			space.uid === U.remote
				? {
						...startTestConfig.spaces![0]!,
						uid: U.remote,
						title: "Remote",
					}
				: space,
		),
		{
			atmosphereUid: U.atmosphere,
			uid: nextSpaceUid,
			mask: [],
			title: "Next",
			width: 2,
			height: 1,
			board: [
				{
					itemUid: U.lens,
					x: 0,
					y: 0,
				},
			],
		},
	],
	start: {
		time: 720,
		currentSpaceUid: U.start,
		initialSpaceUids: [
			U.start,
			U.remote,
		],
	},
};
const reset: OutcomeSchema.Type = {
	type: "space-reset",
	spaceUid: nextSpaceUid,
};
const item: OutcomeSchema.Type = {
	subject: "item" as const,
	type: "item",
	itemUid: U.log,
	quantity: {
		min: 1,
		max: 1,
	},
	placement: "random",
};
const applyFx = (outcome: OutcomeSchema.Type[]) =>
	modifyRuntimeFx((runtime) =>
		Effect.gen(function* () {
			const origin = {
				space: spaceIdFn(runtime, U.remote),
				position: {
					x: 0,
					y: 0,
				},
			};
			const actor = runtime.items.find(({ location }) => location.space === origin.space);
			if (actor === undefined) throw new Error("Expected the real remote outcome actor");
			const resolved = yield* resolveOutcomeTableFx({
				definitions: actor.item,
				ownerItemId: actor.id,
				origin,
				outcome: OutcomePlanSchema.parse({
					type: "roll-set",
					sets: [
						{
							type: "roll",
							weight: 1,
							roll: [
								{
									chance: 1,
									outcome,
								},
							],
						},
					],
				}),
			});
			const placement = yield* applyOutcomeTableFx({
				outcome: resolved,
				runtime,
			});
			if (placement.type === "block") return yield* placement.error;
			const next = placement.runtime;
			return [
				next,
				next,
				[
					{
						type: "outcome:applied",
						originItemId: actor.id,
						effects: placement.effects,
					},
				] as const,
			] as const;
		}),
	);

it("resets only the outcome origin space, preserving authored item/reset order and final spawn facts", () => {
	const result = Effect.runSync(
		Effect.gen(function* () {
			const before = yield* startFx();
			const after = yield* applyFx([
				item,
				reset,
				item,
			]);
			const store = yield* RuntimeStoreFx;
			return {
				before,
				after,
				transition: yield* store.read,
			};
		}).pipe(
			useGameFx({
				config,
			}),
		),
	);
	expect(result.after.currentSpace).toBe(spaceIdFn(result.after, U.start));
	const untouched = result.before.items.find(
		(entry) => entry.location.space === spaceIdFn(result.after, U.start),
	)!;
	expect(result.after.items.find((entry) => entry.id === untouched.id)).toBe(untouched);
	expect(
		Object.fromEntries(
			result.after.spaces.map(({ id, activeDef }) => [
				id,
				activeDef,
			]),
		),
	).toEqual({
		[spaceIdFn(result.after, U.start)]: U.start,
		[spaceIdFn(result.after, U.remote)]: nextSpaceUid,
	});
	expect(
		result.after.items
			.filter((entry) => entry.location.space === spaceIdFn(result.after, U.remote))
			.map((entry) => entry.item.uid),
	).toEqual([
		U.lens,
		U.log,
	]);
	expect(result.transition.events.filter((event) => event.type === "space:reset")).toEqual([
		{
			type: "space:reset",
			space: spaceIdFn(result.after, U.remote),
			spaceUid: nextSpaceUid,
		},
	]);
	const spawns = result.transition.events.filter((event) => event.type === "item:spawned");
	expect(spawns).toHaveLength(1);
	expect(result.after.items.some((entry) => entry.id === spawns[0]?.itemId)).toBe(true);
});

it("refuses an uninitialized named target and resets initialized targets without moving the player or retargeting later outcomes", () => {
	const result = Effect.runSync(
		Effect.gen(function* () {
			yield* startFx();
			const store = yield* RuntimeStoreFx;
			const before = yield* store.read;
			const checkpoint = yield* store.readCheckpoint;
			const refused = yield* applyFx([
				{
					...reset,
					targetSpaceUid: U.room2,
				},
			]).pipe(Effect.result);
			expect(Result.isFailure(refused)).toBe(true);
			if (Result.isFailure(refused))
				expect(refused.failure).toMatchObject({
					_tag: "SpaceNotFoundError",
					spaceUid: U.room2,
				});
			expect(yield* store.read).toBe(before);
			expect(yield* store.readCheckpoint).toEqual(checkpoint);
			// Ordinary initialization owns creation; the subsequent reset only replaces that issued row.
			yield* modifyRuntimeFx((runtime) =>
				Effect.gen(function* () {
					const created = yield* resolveSpaceInstanceFx({
						runtime,
						spaceUid: U.room2,
					});
					if (created === undefined)
						throw new Error("Expected an initialized global target");
					return [
						undefined,
						created.runtime,
					] as const;
				}),
			);
			const after = yield* applyFx([
				{
					...reset,
					targetSpaceUid: U.start,
				},
				{
					...reset,
					targetSpaceUid: U.room2,
				},
				item,
			]);
			return {
				after,
				transition: yield* (yield* RuntimeStoreFx).read,
			};
		}).pipe(
			useGameFx({
				config,
			}),
		),
	);
	expect(result.after.currentSpace).toBe(spaceIdFn(result.after, U.start));
	expect(
		Object.fromEntries(
			result.after.spaces.map(({ id, activeDef }) => [
				id,
				activeDef,
			]),
		),
	).toEqual({
		[spaceIdFn(result.after, U.start)]: nextSpaceUid,
		[spaceIdFn(result.after, U.remote)]: U.remote,
		[spaceIdFn(result.after, U.room2)]: nextSpaceUid,
	});
	expect(
		result.after.items.map((entry) => [
			entry.location.space,
			entry.item.uid,
		]),
	).toEqual(
		expect.arrayContaining([
			[
				spaceIdFn(result.after, U.start),
				U.lens,
			],
			[
				spaceIdFn(result.after, U.remote),
				U.log,
			],
			[
				spaceIdFn(result.after, U.room2),
				U.lens,
			],
		]),
	);
	expect(result.transition.events.filter((event) => event.type === "space:reset")).toEqual([
		{
			type: "space:reset",
			space: spaceIdFn(result.after, U.start),
			spaceUid: nextSpaceUid,
		},
		{
			type: "space:reset",
			space: spaceIdFn(result.after, U.room2),
			spaceUid: nextSpaceUid,
		},
	]);
});

it("a missing global destination rolls back earlier placements without publishing navigation", () => {
	const result = Effect.runSync(
		Effect.gen(function* () {
			yield* startFx();
			const store = yield* RuntimeStoreFx;
			const before = yield* store.read;
			const failed = yield* Effect.result(
				applyFx([
					item,
					{
						type: "space",
						space: {
							type: "space",
							spaceUid: 999_001,
						},
					},
				]),
			);
			return {
				before,
				failed,
				after: yield* store.read,
			};
		}).pipe(
			useGameFx({
				config,
			}),
		),
	);
	expect(Result.isFailure(result.failed)).toBe(true);
	if (Result.isFailure(result.failed))
		expect(result.failed.failure).toMatchObject({
			_tag: "SpaceNotFoundError",
			spaceUid: 999_001,
		});
	expect(result.after).toBe(result.before);
});
