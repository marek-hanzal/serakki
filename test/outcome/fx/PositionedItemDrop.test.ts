import { Effect } from "effect";
import { expect, it } from "vitest";
import { useGameFx } from "~test/support/useGameFx";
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
			target: {
				...base.items.target,
				interactions: [
					{
						uid: "receive-output",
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
									itemUid: "result",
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
			yield* spawnFx("target", "target", 1);
			const store = yield* CommittedTransitionsFx;
			const before = yield* store.read;
			yield* applyFx([
				dropFn(2),
				{
					...dropFn(),
					itemUid: "output",
				},
			]);
			return {
				before,
				after: yield* store.read,
			};
		}).pipe(
			useGameFx({
				config,
			}),
		),
	);
	const beforeTarget = result.before.runtime.items.find(({ id }) => id === "target");
	expect(result.after.sequence).toBe(result.before.sequence + 1);
	expect(result.after.runtime.items.find(({ id }) => id === "target")).toBe(beforeTarget);
	expect(result.after.runtime.currentSpace).toBe(
		readSpaceInstanceIdFn({
			spaceUid: "home",
		}),
	);
	const placed = result.after.runtime.items.filter(({ id }) => id !== "target");
	expect(placed.map(({ item }) => item.uid)).toEqual([
		"source",
		"source",
		"output",
	]);
	expect(placed.map(({ location }) => location.position.x)).toEqual([
		0,
		2,
		3,
	]);
	expect(placed.every(({ interactionSequence }) => interactionSequence === undefined)).toBe(true);
	expect(result.after.events.map(({ type }) => type)).toEqual([
		"item:spawned",
		"item:spawned",
		"item:spawned",
	]);
});

it("uses the free addressed coordinate without searching for nearby interaction targets", () => {
	const result = Effect.runSync(
		Effect.gen(function* () {
			yield* spawnFx("nearby", "target", 2);
			yield* applyFx();
			return yield* (yield* CommittedTransitionsFx).read;
		}).pipe(
			useGameFx({
				config: configFn(),
			}),
		),
	);
	expect(result.runtime.items.find(({ id }) => id === "nearby")?.item.uid).toBe("target");
	expect(result.runtime.items.find(({ item }) => item.uid === "source")?.location).toEqual(
		locationFn(1),
	);
	expect(result.events.map(({ type }) => type)).toEqual([
		"item:spawned",
	]);
});

it("requires ordinary capacity for the whole quantity before publishing any Item", () => {
	const result = Effect.runSync(
		Effect.gen(function* () {
			yield* spawnFx("target", "target", 1);
			const store = yield* CommittedTransitionsFx;
			const before = yield* store.read;
			const rejection = yield* applyFx([
				dropFn(2),
			]).pipe(Effect.result);
			expect(yield* store.read).toBe(before);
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
			const store = yield* CommittedTransitionsFx;
			const before = yield* store.read;
			expect(
				before.runtime.spaceUidByInstance[
					readSpaceInstanceIdFn({
						spaceUid: "remote",
					})
				],
			).toBeUndefined();
			const rejection = yield* applyFx([
				{
					...untargetedDropFn(1, "home"),
					itemUid: "output",
				},
				dropFn(5),
			]).pipe(Effect.result);
			expect(yield* store.read).toBe(before);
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
