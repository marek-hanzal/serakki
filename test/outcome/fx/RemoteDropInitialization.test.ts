import { readInteractionLinesFn } from "~/item-apply-receive/fn/readInteractionLinesFn";
import { Effect } from "effect";
import { expect, it } from "vitest";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { CommittedTransitionsFx } from "~/game-runtime/context/CommittedTransitionsFx";
import { startFx } from "~/game-start/fx/startFx";
import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { useGameFx } from "~test/support/useGameFx";
import { configFn, dropFn, applyFx } from "./PositionedItemInteraction.test/fixture";

const remote = readSpaceInstanceIdFn({
	spaceUid: "remote",
});
const targetFn = (quantity: number) => ({
	...dropFn(quantity),
	target: {
		type: "space" as const,
		spaceUid: "remote",
		selector: {
			type: "group" as const,
			group: "receiver",
		},
	},
});
const coldConfigFn = () => {
	const base = configFn();
	return GameConfigSchema.parse({
		...base,
		items: {
			...base.items,
			target: {
				...base.items.target,
				groups: [
					"receiver",
				],
			},
			result: {
				...base.items.result,
				groups: [
					"receiver",
				],
			},
		},
		spaces: base.spaces.map((space) =>
			space.uid === "remote"
				? {
						...space,
						board: [
							{
								itemUid: "target",
								x: 1,
								y: 0,
							},
						],
					}
				: space,
		),
	});
};

it("initializes a cold remote Board once, interactions the first spawn, and lets a later first-use Drop select the resulting real Item", () => {
	const result = Effect.runSync(
		Effect.gen(function* () {
			yield* startFx();
			const store = yield* CommittedTransitionsFx;
			const before = yield* store.read;
			expect(Object.hasOwn(before.runtime.spaceUidByInstance, remote)).toBe(false);
			yield* applyFx([
				targetFn(2),
				targetFn(1),
			]);
			return {
				before,
				after: yield* store.read,
			};
		}).pipe(
			useGameFx({
				config: coldConfigFn(),
			}),
		),
	);
	const items = result.after.runtime.items.filter(
		(item) => item.location.scope === "board" && item.location.space === remote,
	);
	expect(items.map((item) => item.item.uid).sort()).toEqual([
		"result",
		"source",
		"source",
	]);
	expect(result.after.sequence).toBe(result.before.sequence + 1);
	expect(result.after.runtime.currentSpace).toBe(result.before.runtime.currentSpace);
	expect(result.after.events.filter((event) => event.type === "space:reset")).toHaveLength(1);
	expect(result.after.events.filter((event) => event.type === "item:interacted")).toHaveLength(1);
});

it("rolls cold initialization, every spawn and its Apply/Receive facts back when a later quantity cannot fit", () => {
	const result = Effect.runSync(
		Effect.gen(function* () {
			yield* startFx();
			const store = yield* CommittedTransitionsFx;
			const before = yield* store.read;
			const failure = yield* applyFx([
				targetFn(2),
				targetFn(4),
			]).pipe(Effect.result);
			const after = yield* store.read;
			expect(after).toBe(before);
			expect(Object.hasOwn(after.runtime.spaceUidByInstance, remote)).toBe(false);
			return failure;
		}).pipe(
			useGameFx({
				config: coldConfigFn(),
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

it("keeps outer queries pinned while a newly initialized target supplies real Apply/Receive context", () => {
	const base = coldConfigFn();
	const source = base.items.source;
	const draggedLine = readInteractionLinesFn(source.interactions?.[0]?.dragged)[0]?.uid;
	const config = GameConfigSchema.parse({
		...base,
		items: {
			...base.items,
			source: {
				...source,
				conditions: [
					...source.conditions,
					{
						uid: "condition:receiver",
						title: "Receiver nearby",
						root: {
							type: "group" as const,
							operator: "and" as const,
							uid: "ruleset:receiver",
							title: "Receiver nearby",
							children: [
								{
									type: "range",
									min: 1,
									not: false,
									query: {
										selector: {
											type: "group",
											group: "receiver",
										},
										distance: "close",
									},
								},
							],
							not: false,
						},
					},
				],
				interactions: source.interactions?.map((interaction) => ({
					...interaction,
					dragged: readInteractionLinesFn(interaction.dragged).map((reference) => ({
						...reference,
						available:
							reference.uid === draggedLine
								? "condition:receiver"
								: reference.available,
					})),
				})),
			},
		},
	});
	const result = Effect.runSync(
		Effect.gen(function* () {
			yield* startFx();
			const store = yield* CommittedTransitionsFx;
			const before = yield* store.read;
			const failure = yield* applyFx([
				targetFn(1),
			]).pipe(Effect.result);
			expect(yield* store.read).toBe(before);
			return failure;
		}).pipe(
			useGameFx({
				config,
			}),
		),
	);
	expect(result).toMatchObject({
		_tag: "Failure",
		failure: {
			_tag: "ItemOutcomeInteractionUnavailableError",
			cause: {
				_tag: "InteractionUnavailableError",
			},
		},
	});
});
