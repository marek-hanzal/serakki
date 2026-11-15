import { Effect, Result } from "effect";
import { expect, it } from "vitest";
import {
	inventoryCheckpointFn,
	inventoryTestConfigFn,
	InventoryTestUids as U,
	enterInventoryFx,
} from "~test/space/support/inventoryTestConfig";
import { useGameFx } from "~test/support/useGameFx";
import { CommittedTransitionsFx } from "~/game-runtime/context/CommittedTransitionsFx";
import { modifyRuntimeFx } from "~/game-runtime/fx/modifyRuntimeFx";
import { applyOutcomeTableFx } from "~/outcome/fx/applyOutcomeTableFx";
import type { ResolvedOutcome } from "~/outcome/type/ResolvedOutcome";
import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";

const navigate = {
	type: "space",
	spaceUid: U.initial,
} as const;
const applyFx = (ownerItemId: number, outcome: readonly ResolvedOutcome[]) =>
	modifyRuntimeFx((runtime) =>
		Effect.gen(function* () {
			const home = readSpaceInstanceIdFn({
				spaces: runtime.spaces,
				spaceUid: U.home,
			});
			if (home === undefined) throw new Error("Expected initialized Home");
			const origin = {
				space: home,
				position: {
					x: 0,
					y: 0,
				},
			};
			const applied = yield* applyOutcomeTableFx({
				runtime,
				outcome: {
					origin,
					placementOrigin: origin,
					outcome,
				},
			});
			if (applied.type === "block") return yield* applied.error;
			return [
				undefined,
				applied.runtime,
				[
					{
						type: "outcome:applied",
						originItemId: ownerItemId,
						effects: applied.effects,
					},
				],
			] as const;
		}),
	);

it("coalesces simultaneous owner destruction and lets a later explicit destination win over evacuation", () => {
	const checkpoint = inventoryCheckpointFn();
	const first = checkpoint.state.items[0]!;
	const second = checkpoint.state.items[1]!;
	const result = Effect.runSync(
		Effect.gen(function* () {
			yield* enterInventoryFx(second.id);
			const viewed = yield* enterInventoryFx(first.id);
			yield* applyFx(first.id, [
				{
					type: "remove",
					ownerItemId: first.id,
				},
				{
					type: "remove",
					ownerItemId: second.id,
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
				checkpoint,
			}),
		),
	);
	const remote = readSpaceInstanceIdFn({
		spaces: result.transition.runtime.spaces,
		spaceUid: U.initial,
	});
	expect(remote).toBeDefined();
	expect(result.transition.runtime.currentSpace).toBe(remote);
	expect(result.transition.runtime.spaces).toEqual([
		checkpoint.state.spaces[0],
		{
			id: remote,
			ownerId: 0,
			creatingDef: U.initial,
			activeDef: U.initial,
		},
	]);
	expect(
		result.transition.events.filter((event) => event.type === "current-space:changed"),
	).toEqual([
		{
			type: "current-space:changed",
			previousSpace: result.viewed.currentSpace,
			currentSpace: remote,
			destroyedSpaceUid: U.room,
		},
	]);
});

it("does not call an explicit departure followed by offscreen destruction an evacuation", () => {
	const checkpoint = inventoryCheckpointFn();
	const first = checkpoint.state.items[0]!;
	const result = Effect.runSync(
		Effect.gen(function* () {
			const viewed = yield* enterInventoryFx(first.id);
			yield* applyFx(first.id, [
				navigate,
				{
					type: "remove",
					ownerItemId: first.id,
				},
			]);
			return {
				viewed,
				transition: yield* (yield* CommittedTransitionsFx).read,
			};
		}).pipe(
			useGameFx({
				config: inventoryTestConfigFn(),
				checkpoint,
			}),
		),
	);
	const remote = readSpaceInstanceIdFn({
		spaces: result.transition.runtime.spaces,
		spaceUid: U.initial,
	});
	expect(remote).toBeDefined();
	expect(result.transition.runtime.currentSpace).toBe(remote);
	expect(
		result.transition.runtime.spaces.find(({ id }) => id === result.viewed.currentSpace),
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
	const checkpoint = inventoryCheckpointFn();
	const first = checkpoint.state.items[0]!;
	const result = Effect.runSync(
		Effect.gen(function* () {
			yield* enterInventoryFx(first.id);
			const transitions = yield* CommittedTransitionsFx;
			const before = yield* transitions.read;
			const rejected = yield* applyFx(first.id, [
				{
					type: "remove",
					ownerItemId: first.id,
				},
				{
					type: "item",
					itemUid: U.token,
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
				checkpoint,
			}),
		),
	);
	expect(Result.isFailure(result.rejected)).toBe(true);
	expect(result.after).toBe(result.before);
});

it("propagates evacuation from a reset that destroys the viewed nested room, while retaining the reset identity", () => {
	const checkpoint = inventoryCheckpointFn();
	const first = checkpoint.state.items[0]!;
	const home = checkpoint.state.currentSpace;
	const result = Effect.runSync(
		Effect.gen(function* () {
			const viewed = yield* enterInventoryFx(first.id);
			yield* applyFx(first.id, [
				{
					type: "space-reset",
					space: home,
					spaceUid: U.room7,
				},
			]);
			return {
				viewed,
				transition: yield* (yield* CommittedTransitionsFx).read,
			};
		}).pipe(
			useGameFx({
				config: inventoryTestConfigFn(),
				checkpoint,
			}),
		),
	);
	expect(result.transition.runtime.currentSpace).toBe(home);
	expect(result.transition.runtime.spaces).toEqual([
		{
			id: home,
			ownerId: 0,
			creatingDef: U.home,
			activeDef: U.room7,
		},
	]);
	expect(
		result.transition.events.filter((event) => event.type === "current-space:changed"),
	).toEqual([
		{
			type: "current-space:changed",
			previousSpace: result.viewed.currentSpace,
			currentSpace: home,
			destroyedSpaceUid: U.room,
		},
	]);
});
