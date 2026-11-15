import { Effect } from "effect";
import { expect, it } from "vitest";
import { useGameFx } from "~test/support/useGameFx";
import { InteractionTestUids as U } from "~test/item-apply-receive/support/createInteractionTestConfig";
import { CommittedTransitionsFx } from "~/game-runtime/context/CommittedTransitionsFx";
import { startFx } from "~/game-start/fx/startFx";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import {
	configFn,
	dropFn,
	untargetedDropFn,
	applyFx,
	spawnFx,
	locationFn,
} from "./PositionedItemDrop.test/fixture";

it("places the complete cohort around an occupied coordinate without invoking matching Apply or Receive", () => {
	const base = configFn();
	const config = GameConfigSchema.parse({
		...base,
		items: {
			...base.items,
			[U.target]: {
				...base.items[U.target],
				interactions: [
					{
						uid: 502,
						on: "receive",
						selector: {
							type: "any",
						},
						dragged: {
							type: "sequence",
							outcome: [
								{
									type: "remove",
								},
							],
						},
						receiver: {
							type: "sequence",
							outcome: [
								{
									type: "replace",
									itemUid: U.result,
								},
							],
						},
					},
				],
			},
		},
	});
	const result = Effect.runSync(
		Effect.gen(function* () {
			const target = yield* spawnFx(U.target, 1);
			const actor = yield* spawnFx(U.blocker, 0, U.home);
			const store = yield* CommittedTransitionsFx;
			const before = yield* store.read;
			yield* applyFx(actor.id, [
				dropFn(2),
				{
					...dropFn(),
					itemUid: U.output,
				},
			]);
			return {
				actor,
				target,
				before,
				after: yield* store.read,
			};
		}).pipe(
			useGameFx({
				config,
			}),
		),
	);
	const beforeTarget = result.before.runtime.items.find(({ id }) => id === result.target.id);
	expect(result.after.sequence).toBe(result.before.sequence + 1);
	expect(result.after.runtime.items.find(({ id }) => id === result.target.id)).toBe(beforeTarget);
	const home = locationFn(result.after.runtime, 0, U.home);
	expect(result.after.runtime.currentSpace).toBe(home.space);
	expect(result.after.runtime.items.find(({ id }) => id === result.actor.id)).toBe(result.actor);
	expect(result.actor.location).toEqual(home);
	expect(result.after.runtime.items.map(({ item }) => item.uid)).toEqual([
		U.target,
		U.blocker,
		U.source,
		U.source,
		U.output,
	]);
	const remote = locationFn(result.after.runtime, 1).space;
	const placed = result.after.runtime.items.filter(
		(item) => item.location.space === remote && item.id !== result.target.id,
	);
	expect(placed.map(({ item }) => item.uid)).toEqual([
		U.source,
		U.source,
		U.output,
	]);
	expect(placed.map(({ location }) => location.position.x)).toEqual([
		0,
		2,
		3,
	]);
	expect(result.after.events.map(({ type }) => type)).toEqual([
		"item:spawned",
		"item:spawned",
		"item:spawned",
	]);
});

it("uses the free addressed coordinate without searching for nearby interaction targets", () => {
	const result = Effect.runSync(
		Effect.gen(function* () {
			const nearby = yield* spawnFx(U.target, 2);
			const actor = yield* spawnFx(U.blocker, 0, U.home);
			yield* applyFx(actor.id);
			return {
				nearby,
				actor,
				transition: yield* (yield* CommittedTransitionsFx).read,
			};
		}).pipe(
			useGameFx({
				config: configFn(),
			}),
		),
	);
	expect(
		result.transition.runtime.items.find(({ id }) => id === result.nearby.id)?.item.uid,
	).toBe(U.target);
	expect(
		result.transition.runtime.items.find(({ item }) => item.uid === U.source)?.location,
	).toEqual(locationFn(result.transition.runtime, 1));
	expect(result.transition.runtime.items.find(({ id }) => id === result.actor.id)).toBe(
		result.actor,
	);
	expect(result.actor.location).toEqual(locationFn(result.transition.runtime, 0, U.home));
	expect(result.transition.events.map(({ type }) => type)).toEqual([
		"item:spawned",
	]);
});

it("requires ordinary capacity for the whole quantity before publishing any Item", () => {
	const result = Effect.runSync(
		Effect.gen(function* () {
			yield* spawnFx(U.target, 1);
			const actor = yield* spawnFx(U.blocker, 0, U.home);
			const store = yield* CommittedTransitionsFx;
			const before = yield* store.read;
			const rejection = yield* applyFx(actor.id, [
				dropFn(2),
			]).pipe(Effect.result);
			const after = yield* store.read;
			expect(after).toBe(before);
			expect(after.runtime.items.find(({ id }) => id === actor.id)).toBe(actor);
			expect(actor.location).toEqual(locationFn(after.runtime, 0, U.home));
			return rejection;
		}).pipe(
			useGameFx({
				config: configFn(2),
			}),
		),
	);
	expect(result).toMatchObject({
		_tag: "Failure",
		failure: {
			_tag: "PlacementUnavailableError",
		},
	});
});

it("rolls back earlier Outcomes and fresh destination initialization when the complete quantity cannot fit", () => {
	const result = Effect.runSync(
		Effect.gen(function* () {
			yield* startFx();
			const actor = yield* spawnFx(U.blocker, 0, U.home);
			const store = yield* CommittedTransitionsFx;
			const before = yield* store.read;
			expect(
				readSpaceInstanceIdFn({
					spaces: before.runtime.spaces,
					spaceUid: U.remote,
				}),
			).toBeUndefined();
			const rejection = yield* applyFx(actor.id, [
				{
					...untargetedDropFn(1, U.home),
					itemUid: U.output,
				},
				dropFn(5),
			]).pipe(Effect.result);
			const after = yield* store.read;
			expect(after).toBe(before);
			expect(after.runtime.items.find(({ id }) => id === actor.id)).toBe(actor);
			expect(actor.location).toEqual(locationFn(after.runtime, 0, U.home));
			return rejection;
		}).pipe(
			useGameFx({
				config: configFn(),
			}),
		),
	);
	expect(result).toMatchObject({
		_tag: "Failure",
		failure: {
			_tag: "PlacementUnavailableError",
		},
	});
});
