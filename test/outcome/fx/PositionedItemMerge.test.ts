import { Effect } from "effect";
import { expect, it } from "vitest";
import { useGameFx } from "~test/support/useGameFx";
import { CommittedTransitionsFx } from "~/game-runtime/context/CommittedTransitionsFx";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import {
	configFn,
	dropFn,
	applyFx,
	spawnFx,
	locationFn,
	replaceRule,
	tableFn,
} from "./PositionedItemMerge.test/fixture";

it("places then consumes a remote output through canonical replacement in one publication without ghost births", () => {
	const result = Effect.runSync(
		Effect.gen(function* () {
			yield* spawnFx("target", "target", 1);
			const store = yield* CommittedTransitionsFx;
			const before = yield* store.read;
			yield* applyFx();
			return {
				before,
				after: yield* store.read,
			};
		}).pipe(
			useGameFx({
				config: configFn(),
			}),
		),
	);
	expect(result.after.sequence).toBe(result.before.sequence + 1);
	expect(result.after.runtime.currentSpace).toBe(0);
	expect(result.after.runtime.items).toMatchObject([
		{
			id: "target",
			item: {
				uid: "result",
			},
			location: locationFn(1),
		},
	]);
	expect(result.after.events).toEqual([
		expect.objectContaining({
			type: "item:merged",
			sourceItemUid: "source",
			targetItemId: "target",
			resultItemUid: "result",
			via: "placement",
			targetLocation: locationFn(1),
		}),
	]);
});

it.each([
	"empty",
	"unmatched",
	"unpositioned",
] as const)("retains ordinary placement for %s without searching nearby merge targets", (mode) => {
	const result = Effect.runSync(
		Effect.gen(function* () {
			if (mode === "unmatched") yield* spawnFx("blocker", "blocker", 1);
			yield* spawnFx("nearby", "target", 2);
			const drop = dropFn();
			if (mode === "unpositioned") {
				const { position: _, ...ordinary } = drop;
				yield* applyFx([
					ordinary,
				]);
			} else
				yield* applyFx([
					drop,
				]);
			return yield* (yield* CommittedTransitionsFx).read;
		}).pipe(
			useGameFx({
				config: configFn(),
			}),
		),
	);
	expect(result.runtime.items.find((item) => item.id === "nearby")?.item.uid).toBe("target");
	expect(result.runtime.items.find((item) => item.item.uid === "source")?.location).toEqual(
		locationFn(mode === "unmatched" ? 0 : 1),
	);
	expect(result.events.map((event) => event.type)).toEqual([
		"item:spawned",
	]);
});

it("never merges a newly placed identity with itself even when its selector matches", () => {
	const config = configFn({
		target: {
			type: "item",
			itemUid: "source",
		},
		action: "consume",
		effect: "remove",
	});
	const result = Effect.runSync(
		Effect.gen(function* () {
			yield* applyFx();
			return yield* (yield* CommittedTransitionsFx).read;
		}).pipe(
			useGameFx({
				config,
			}),
		),
	);
	expect(result.runtime.items).toMatchObject([
		{
			item: {
				uid: "source",
			},
			location: locationFn(1),
		},
	]);
	expect(result.events.map((event) => event.type)).toEqual([
		"item:spawned",
	]);
});

it("settles quantity in order against the same target's evolving definition", () => {
	const config = configFn([
		replaceRule,
		{
			...replaceRule,
			target: {
				type: "item",
				itemUid: "result",
			},
			result: "output",
		},
	]);
	const result = Effect.runSync(
		Effect.gen(function* () {
			yield* spawnFx("target", "target", 1);
			yield* applyFx([
				dropFn(2),
			]);
			return yield* (yield* CommittedTransitionsFx).read;
		}).pipe(
			useGameFx({
				config,
			}),
		),
	);
	expect(result.runtime.items).toMatchObject([
		{
			id: "target",
			item: {
				uid: "output",
			},
			location: locationFn(1),
		},
	]);
	expect(
		result.events
			.filter((event) => event.type === "item:merged")
			.map((event) => event.targetItemUid),
	).toEqual([
		"target",
		"result",
	]);
});

it.each([
	1,
	2,
])("requires ordinary capacity for all %i outputs before any consume merge", (quantity) => {
	const result = Effect.runSync(
		Effect.gen(function* () {
			yield* spawnFx("target", "target", 1);
			if (quantity === 1) yield* spawnFx("blocker", "blocker", 0);
			const store = yield* CommittedTransitionsFx;
			const before = yield* store.read;
			const rejection = yield* applyFx([
				dropFn(quantity),
			]).pipe(Effect.result);
			expect(yield* store.read).toBe(before);
			return rejection;
		}).pipe(
			useGameFx({
				config: configFn(replaceRule, 2),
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

it("uses receiver-owned transport but preserves explicit source-rule priority", () => {
	const base = configFn();
	const config = GameConfigSchema.parse({
		...base,
		items: {
			...base.items,
			target: {
				...base.items.target,
				merge: [
					{
						action: "space",
						space: 2,
						effect: "keep",
					},
				],
			},
		},
	});
	const result = Effect.runSync(
		Effect.gen(function* () {
			yield* spawnFx("explicit", "target", 1);
			yield* applyFx();
			yield* spawnFx("receiver", "target", 2);
			const drop = dropFn();
			yield* applyFx([
				{
					...drop,
					itemUid: "output",
					position: {
						x: 2,
						y: 0,
					},
				},
			]);
			return yield* (yield* CommittedTransitionsFx).read;
		}).pipe(
			useGameFx({
				config,
			}),
		),
	);
	expect(result.runtime.items.find((item) => item.id === "explicit")?.item.uid).toBe("result");
	expect(result.runtime.items.find((item) => item.item.uid === "source")).toBeUndefined();
	expect(result.runtime.items.find((item) => item.item.uid === "output")?.location).toMatchObject(
		{
			scope: "board",
			space: 2,
		},
	);
	expect(result.runtime.currentSpace).toBe(0);
	expect(result.events).toContainEqual(
		expect.objectContaining({
			type: "item:merged",
			action: "space",
			via: "placement",
		}),
	);
});

it("rolls back earlier outcomes and target replacement when merge output cannot fit", () => {
	const config = configFn({
		...replaceRule,
		outcome: tableFn([
			{
				...dropFn(4),
				position: undefined,
				itemUid: "output",
			},
		]),
	});
	const rejection = Effect.runSync(
		Effect.gen(function* () {
			yield* spawnFx("target", "target", 1);
			const store = yield* CommittedTransitionsFx;
			const before = yield* store.read;
			const result = yield* applyFx([
				{
					...dropFn(),
					position: undefined,
					space: 0,
					itemUid: "output",
				},
				dropFn(),
			]).pipe(Effect.result);
			expect(yield* store.read).toBe(before);
			return result;
		}).pipe(
			useGameFx({
				config,
			}),
		),
	);
	expect(rejection).toMatchObject({
		_tag: "Failure",
		failure: {
			_tag: "PlacementUnavailableError",
		},
	});
});

it("does not resurrect later quantity identities destroyed by a nested Template reset", () => {
	const base = configFn({
		...replaceRule,
		outcome: tableFn([
			{
				type: "template",
				templateUid: "empty",
				space: 1,
				rules: [],
			},
		]),
	});
	const config = GameConfigSchema.parse({
		...base,
		templates: [
			{
				uid: "empty",
				title: "Empty",
				width: 4,
				height: 1,
				board: [],
			},
		],
	});
	const result = Effect.runSync(
		Effect.gen(function* () {
			yield* spawnFx("target", "target", 1);
			yield* applyFx([
				dropFn(2),
			]);
			return yield* (yield* CommittedTransitionsFx).read;
		}).pipe(
			useGameFx({
				config,
			}),
		),
	);
	expect(result.runtime.items).toEqual([]);
	expect(result.events.filter((event) => event.type === "item:merged")).toHaveLength(1);
	expect(result.events.some((event) => event.type === "item:spawned")).toBe(false);
	expect(result.events).toContainEqual(
		expect.objectContaining({
			type: "board:template-applied",
			space: 1,
		}),
	);
});
