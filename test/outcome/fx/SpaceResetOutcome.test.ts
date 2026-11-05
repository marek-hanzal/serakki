import { constantConditions } from "~test/condition/support/constantConditions";
import { constantOutcomeConditions } from "~test/condition/support/constantConditions";
import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { Effect, Result } from "effect";
import { expect, it } from "vitest";
import { startTestConfig } from "~test/game-start/support/startTestConfig";
import { useGameFx } from "~test/support/useGameFx";
import { startFx } from "~/game-start/fx/startFx";
import { modifyRuntimeFx } from "~/game-runtime/fx/modifyRuntimeFx";
import { RuntimeStoreFx } from "~/game-runtime/context/RuntimeStoreFx";
import { applyOutcomeTableFx } from "~/outcome/fx/applyOutcomeTableFx";
import { resolveOutcomeTableFx } from "~/outcome/fx/resolveOutcomeTableFx";
import { OutcomeTableSchema } from "~/outcome/schema/OutcomeTableSchema";
import type { OutcomeSchema } from "~/outcome/schema/OutcomeSchema";

const config = {
	...startTestConfig,
	spaces: [
		...startTestConfig.spaces!.map((space) =>
			space.uid === "remote"
				? {
						...startTestConfig.spaces![0]!,
						uid: "remote",
						title: "Remote",
					}
				: space,
		),
		{
			conditions: [],
			lines: [],
			atmosphereUid: "atmosphere:default",
			uid: "next",
			mask: [],
			title: "Next",
			width: 2,
			height: 1,
			board: [
				{
					itemUid: "lens",
					x: 0,
					y: 0,
				},
			],
		},
	],
	start: {
		time: 720,
		currentSpaceUid: "start",
		initialSpaceUids: [
			"start",
			"remote",
		],
	},
};
const reset: OutcomeSchema.Type = {
	type: "space-reset",
	spaceUid: "next",
	...constantOutcomeConditions,
};
const item: OutcomeSchema.Type = {
	subject: "item" as const,
	type: "item",
	itemUid: "log",
	quantity: {
		min: 1,
		max: 1,
	},
	placement: "random",
	...constantOutcomeConditions,
};
const applyFx = (outcome: OutcomeSchema.Type[]) =>
	modifyRuntimeFx((runtime) =>
		Effect.gen(function* () {
			const origin = {
				scope: "board" as const,
				space: readSpaceInstanceIdFn({
					spaceUid: "remote",
				}),
				position: {
					x: 0,
					y: 0,
				},
			};
			const resolved = yield* resolveOutcomeTableFx({
				definitions: {
					uid: "test-outcome-owner",
					...constantConditions,
				},
				ownerItemId: "test-outcome-owner",
				origin,
				outcome: OutcomeTableSchema.parse({
					type: "roll-set",
					sets: [
						{
							type: "roll",
							weight: 1,
							...constantOutcomeConditions,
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
						originItemId: "source",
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
	expect(result.after.currentSpace).toBe(
		readSpaceInstanceIdFn({
			spaceUid: "start",
		}),
	);
	const untouched = result.before.items.find(
		(entry) =>
			entry.location.scope === "board" &&
			entry.location.space ===
				readSpaceInstanceIdFn({
					spaceUid: "start",
				}),
	)!;
	expect(result.after.items.find((entry) => entry.id === untouched.id)).toBe(untouched);
	expect(result.after.spaceUidByInstance).toEqual({
		[readSpaceInstanceIdFn({
			spaceUid: "start",
		})]: "start",
		[readSpaceInstanceIdFn({
			spaceUid: "remote",
		})]: "next",
	});
	expect(
		result.after.items
			.filter(
				(entry) =>
					entry.location.scope === "board" &&
					entry.location.space ===
						readSpaceInstanceIdFn({
							spaceUid: "remote",
						}),
			)
			.map((entry) => entry.item.uid),
	).toEqual([
		"lens",
		"log",
	]);
	expect(result.transition.events.filter((event) => event.type === "space:reset")).toEqual([
		{
			type: "space:reset",
			space: readSpaceInstanceIdFn({
				spaceUid: "remote",
			}),
			spaceUid: "next",
		},
	]);
	const spawns = result.transition.events.filter((event) => event.type === "item:spawned");
	expect(spawns).toHaveLength(1);
	expect(result.after.items.some((entry) => entry.id === spawns[0]?.itemId)).toBe(true);
});

it("creates and replaces explicit target spaces without moving the player or retargeting later outcomes", () => {
	const result = Effect.runSync(
		Effect.gen(function* () {
			yield* startFx();
			const after = yield* applyFx([
				{
					...reset,
					targetSpaceUid: "start",
				},
				{
					...reset,
					targetSpaceUid: "room-2",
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
	expect(result.after.currentSpace).toBe(
		readSpaceInstanceIdFn({
			spaceUid: "start",
		}),
	);
	expect(result.after.spaceUidByInstance).toEqual({
		[readSpaceInstanceIdFn({
			spaceUid: "start",
		})]: "next",
		[readSpaceInstanceIdFn({
			spaceUid: "remote",
		})]: "remote",
		[readSpaceInstanceIdFn({
			spaceUid: "room-2",
		})]: "next",
	});
	expect(
		result.after.items
			.filter((entry) => entry.location.scope === "board")
			.map((entry) => [
				entry.location.scope === "board" ? entry.location.space : undefined,
				entry.item.uid,
			]),
	).toEqual(
		expect.arrayContaining([
			[
				readSpaceInstanceIdFn({
					spaceUid: "start",
				}),
				"lens",
			],
			[
				readSpaceInstanceIdFn({
					spaceUid: "remote",
				}),
				"log",
			],
			[
				readSpaceInstanceIdFn({
					spaceUid: "room-2",
				}),
				"lens",
			],
		]),
	);
	expect(result.transition.events.filter((event) => event.type === "space:reset")).toEqual([
		{
			type: "space:reset",
			space: readSpaceInstanceIdFn({
				spaceUid: "start",
			}),
			spaceUid: "next",
		},
		{
			type: "space:reset",
			space: readSpaceInstanceIdFn({
				spaceUid: "room-2",
			}),
			spaceUid: "next",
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
							spaceUid: "missing",
						},
						...constantOutcomeConditions,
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
			spaceUid: "missing",
		});
	expect(result.after).toBe(result.before);
});
