import {
	secondReplacementBinding,
	targetOutcomeBindingFn,
} from "./PositionedItemMerge.test/fixture";
import {
	constantConditions,
	constantOutcomeConditions,
} from "~test/condition/support/constantConditions";
import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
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
	expect(result.after.runtime.currentSpace).toBe(
		readSpaceInstanceIdFn({
			spaceUid: "home",
		}),
	);
	expect(result.after.runtime.items).toMatchObject([
		{
			item: {
				uid: "result",
			},
			location: locationFn(1),
		},
	]);
	expect(result.after.runtime.items.some(({ id }) => id === "target")).toBe(false);
	expect(result.after.events).toEqual([
		expect.objectContaining({
			type: "item:merged",
			sourceItemUid: "source",
			targetItemId: "target",
			on: "dragged",
			mergeUid: replaceRule.rule.uid,
			via: "placement",
			targetLocation: locationFn(1),
		}),
		expect.objectContaining({
			type: "item:removed",
			snapshot: expect.objectContaining({
				id: "target",
			}),
		}),
		expect.objectContaining({
			type: "item:spawned",
			itemUid: "result",
			originItemId: "target",
			location: locationFn(1),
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
		rule: {
			uid: "merge:bfa400232821d9b3c8606357",
			on: "dragged" as const,
			first: "dragged",
			target: {
				type: "item",
				itemUid: "source",
			},
			dragged: [
				{
					lineUid: "merge-line:bfa400232821d9b3c8606357:dragged",
					weight: 1,
				},
			],
			receiver: [
				{
					lineUid: "merge-line:bfa400232821d9b3c8606357:target",
					weight: 1,
				},
			],
		},
		lines: [
			{
				uid: "merge-line:bfa400232821d9b3c8606357:dragged",
				title: "dragged Merge",
				enable: "condition:always",
				disable: "condition:never",
				input: [],
				outcome: [
					{
						weight: 1,
						enable: "condition:always",
						disable: "condition:never",
						roll: [
							{
								type: "guaranteed",
								outcome: [
									{
										type: "remove",
										enable: "condition:always",
										disable: "condition:never",
									},
								],
							},
						],
					},
				],
			},
			{
				uid: "merge-line:bfa400232821d9b3c8606357:target",
				title: "target Merge",
				enable: "condition:always",
				disable: "condition:never",
				input: [],
				outcome: [
					{
						weight: 1,
						enable: "condition:always",
						disable: "condition:never",
						roll: [
							{
								type: "guaranteed",
								outcome: [
									{
										type: "remove",
										enable: "condition:always",
										disable: "condition:never",
									},
								],
							},
						],
					},
				],
			},
		],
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
	expect(result.runtime.items).toHaveLength(1);
	expect(result.runtime.items).toEqual(
		expect.arrayContaining(
			[
				{
					item: {
						uid: "source",
					},
					location: locationFn(1),
				},
			].map((item) =>
				expect.objectContaining({
					...item,
					item: expect.objectContaining(item.item),
				}),
			),
		),
	);
	expect(result.events.map((event) => event.type)).toEqual([
		"item:spawned",
		"space:reset",
	]);
});

it("merges only the first placed identity and leaves its sibling despite a matching next rule", () => {
	const config = configFn([
		replaceRule,
		secondReplacementBinding,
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
	expect(result.runtime.items).toHaveLength(2);
	expect(result.runtime.items).toEqual(
		expect.arrayContaining(
			[
				{
					item: {
						uid: "result",
					},
					location: locationFn(1),
				},
				{
					item: {
						uid: "source",
					},
					location: locationFn(2),
				},
			].map((item) =>
				expect.objectContaining({
					...item,
					item: expect.objectContaining(item.item),
				}),
			),
		),
	);
	expect(
		result.events
			.filter((event) => event.type === "item:merged")
			.map((event) => event.targetItemUid),
	).toEqual([
		"target",
	]);
});

it("requires ordinary capacity for the whole quantity before any consume merge", () => {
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
				...constantConditions,
				...base.items.target,
				merge: [
					{
						uid: "merge:9c2f0be9b4933f3bc477578d",
						on: "received" as const,
						first: "dragged",
						dragged: [
							{
								lineUid: "merge-line:9c2f0be9b4933f3bc477578d:dragged",
								weight: 1,
							},
						],
					},
				],
				lines: [
					{
						uid: "merge-line:9c2f0be9b4933f3bc477578d:dragged",
						title: "dragged Merge",
						enable: "condition:always",
						disable: "condition:never",
						input: [],
						outcome: [
							{
								weight: 1,
								enable: "condition:always",
								disable: "condition:never",
								roll: [
									{
										type: "guaranteed",
										outcome: [
											{
												type: "item",
												subject: "self",
												placement: "drop",
												destination: {
													type: "space",
													spaceUid: "room-2",
												},
												enable: "condition:always",
												disable: "condition:never",
											},
										],
									},
								],
							},
						],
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
	expect(result.runtime.items.some((item) => item.id === "explicit")).toBe(false);
	expect(result.runtime.items.find((item) => item.item.uid === "result")).toBeDefined();
	expect(result.runtime.items.find((item) => item.item.uid === "source")).toBeUndefined();
	expect(result.runtime.items.find((item) => item.item.uid === "output")?.location).toMatchObject(
		{
			scope: "board",
			space: readSpaceInstanceIdFn({
				spaceUid: "room-2",
			}),
		},
	);
	expect(result.runtime.currentSpace).toBe(
		readSpaceInstanceIdFn({
			spaceUid: "home",
		}),
	);
	expect(result.events).toContainEqual(
		expect.objectContaining({
			type: "item:merged",
			on: "received",
			via: "placement",
		}),
	);
});

it("rolls back earlier outcomes and target replacement when merge output cannot fit", () => {
	const config = configFn(
		targetOutcomeBindingFn(
			tableFn([
				{
					...dropFn(4),
					position: undefined,
					itemUid: "output",
				},
			]),
		),
	);
	const rejection = Effect.runSync(
		Effect.gen(function* () {
			yield* spawnFx("target", "target", 1);
			const store = yield* CommittedTransitionsFx;
			const before = yield* store.read;
			const result = yield* applyFx([
				{
					...dropFn(),
					position: undefined,
					destination: {
						type: "space",
						spaceUid: "home",
					},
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

it("does not resurrect later quantity identities destroyed by a nested Space reset", () => {
	const base = configFn(
		targetOutcomeBindingFn(
			tableFn([
				{
					type: "space-reset",
					spaceUid: "empty",
					targetSpaceUid: "remote",
					...constantOutcomeConditions,
					disable: "condition:source-in-stack",
				},
			]),
		),
	);
	const config = GameConfigSchema.parse({
		...base,
		items: {
			...base.items,
			source: {
				...base.items.source,
				ruleSets: [
					...base.items.source.ruleSets,
					{
						uid: "ruleset:source-in-stack",
						title: "Exact spawned source is sleeping",
						rules: [
							{
								type: "in-stack",
								not: false,
							},
						],
					},
				],
				conditions: [
					...base.items.source.conditions,
					{
						uid: "condition:source-in-stack",
						title: "Exact spawned source is sleeping",
						ruleSets: [
							{
								ruleSetUid: "ruleset:source-in-stack",
								not: false,
							},
						],
					},
				],
			},
		},

		spaces: [
			...base.spaces,
			{
				atmosphereUid: "atmosphere:default",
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
			type: "space:reset",
			space: readSpaceInstanceIdFn({
				spaceUid: "remote",
			}),
		}),
	);
});
