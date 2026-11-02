import { Effect, Result } from "effect";
import { expect, it } from "vitest";
import {
	inventoryStateFn,
	inventoryTestConfigFn,
	enterInventoryFx,
} from "~test/space/support/inventoryTestConfig";
import { useGameFx } from "~test/support/useGameFx";
import { CommittedTransitionsFx } from "~/game-runtime/context/CommittedTransitionsFx";
import { modifyRuntimeFx } from "~/game-runtime/fx/modifyRuntimeFx";
import { applyOutcomeTableFx } from "~/outcome/fx/applyOutcomeTableFx";
import type { ResolvedOutcome } from "~/outcome/type/ResolvedOutcome";
import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";

const home = readSpaceInstanceIdFn({
	spaceUid: "home",
});
const remote = readSpaceInstanceIdFn({
	spaceUid: "initial",
});
const navigate = {
	type: "space",
	space: remote,
	spaceUid: "initial",
} as const;
const remove = {
	type: "remove",
	ownerItemId: "first",
} as const;

const applyFx = (outcome: readonly ResolvedOutcome[]) =>
	modifyRuntimeFx((runtime) =>
		Effect.gen(function* () {
			const applied = yield* applyOutcomeTableFx({
				runtime,
				outcome: {
					roll: [
						{
							origin: {
								scope: "board",
								space: home,
								position: {
									x: 0,
									y: 0,
								},
							},
							outcome,
						},
					],
				},
			});
			if (applied.type === "block") return yield* applied.error;
			return [
				undefined,
				applied.runtime,
				[
					{
						type: "outcome:applied",
						originItemId: "first",
						effects: applied.effects,
					},
				],
			] as const;
		}),
	);

it("coalesces simultaneous owner destruction and lets a later explicit destination win over evacuation", () => {
	const result = Effect.runSync(
		Effect.gen(function* () {
			yield* enterInventoryFx("second");
			const viewed = yield* enterInventoryFx("first");
			yield* applyFx([
				remove,
				{
					type: "remove",
					ownerItemId: "second",
				},
				navigate,
			]);
			return {
				viewed,
				transition: yield* (yield* CommittedTransitionsFx).read,
			};
		}).pipe(
			useGameFx({
				config: inventoryTestConfigFn(),
				state: inventoryStateFn(),
			}),
		),
	);
	expect(result.transition.runtime.currentSpace).toBe(remote);
	expect(result.transition.runtime.spaceUidByInstance).toEqual({
		[home]: "home",
		[remote]: "initial",
	});
	expect(
		result.transition.events.filter((event) => event.type === "current-space:changed"),
	).toEqual([
		{
			type: "current-space:changed",
			previousSpace: result.viewed.currentSpace,
			currentSpace: remote,
			destroyedSpaceUid: "room",
		},
	]);
});

it("does not call an explicit departure followed by offscreen destruction an evacuation", () => {
	const result = Effect.runSync(
		Effect.gen(function* () {
			const viewed = yield* enterInventoryFx("first");
			yield* applyFx([
				navigate,
				remove,
			]);
			return {
				viewed,
				transition: yield* (yield* CommittedTransitionsFx).read,
			};
		}).pipe(
			useGameFx({
				config: inventoryTestConfigFn(),
				state: inventoryStateFn(),
			}),
		),
	);
	expect(result.transition.runtime.currentSpace).toBe(remote);
	expect(
		result.transition.runtime.spaceUidByInstance[result.viewed.currentSpace],
	).toBeUndefined();
	expect(
		result.transition.events.filter((event) => event.type === "current-space:changed"),
	).toEqual([
		{
			type: "current-space:changed",
			previousSpace: result.viewed.currentSpace,
			currentSpace: remote,
		},
	]);
});

it("rolls back evacuation, destroyed rooms and their facts when a later output cannot fit", () => {
	const result = Effect.runSync(
		Effect.gen(function* () {
			yield* enterInventoryFx("first");
			const transitions = yield* CommittedTransitionsFx;
			const before = yield* transitions.read;
			const rejected = yield* applyFx([
				remove,
				{
					type: "item",
					itemUid: "token",
					quantity: 99,
					placement: "drop",
				},
			]).pipe(Effect.result);
			return {
				before,
				rejected,
				after: yield* transitions.read,
			};
		}).pipe(
			useGameFx({
				config: inventoryTestConfigFn(),
				state: inventoryStateFn(),
			}),
		),
	);
	expect(Result.isFailure(result.rejected)).toBe(true);
	expect(result.after).toBe(result.before);
});

it("propagates evacuation from a reset that destroys the viewed nested room, while retaining the reset identity", () => {
	const result = Effect.runSync(
		Effect.gen(function* () {
			const viewed = yield* enterInventoryFx("first");
			yield* applyFx([
				{
					type: "space-reset",
					space: home,
					spaceUid: "room-7",
				},
			]);
			return {
				viewed,
				transition: yield* (yield* CommittedTransitionsFx).read,
			};
		}).pipe(
			useGameFx({
				config: inventoryTestConfigFn(),
				state: inventoryStateFn(),
			}),
		),
	);
	expect(result.transition.runtime.currentSpace).toBe(home);
	expect(result.transition.runtime.spaceUidByInstance).toEqual({
		[home]: "room-7",
	});
	expect(
		result.transition.events.filter((event) => event.type === "current-space:changed"),
	).toEqual([
		{
			type: "current-space:changed",
			previousSpace: result.viewed.currentSpace,
			currentSpace: home,
			destroyedSpaceUid: "room",
		},
	]);
});
