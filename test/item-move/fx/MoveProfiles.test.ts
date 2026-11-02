import { Effect } from "effect";
import { describe, expect, it } from "vitest";
import {
	constantLineConditions,
	constantOutcomeConditions,
} from "~test/condition/support/constantConditions";
import { createInteractionTestConfig } from "~test/item-apply-receive/support/createInteractionTestConfig";
import { spawnItemFx } from "~test/support/spawnItemFx";
import { useGameFx } from "~test/support/useGameFx";
import { modifyRuntimeFx } from "~/game-runtime/fx/modifyRuntimeFx";
import { readBoardRuntimeItemByIdFx } from "~/game-runtime/fx/readBoardRuntimeItemByIdFx";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import { advanceRuntimeElapsedFx } from "~/game-tick/fx/advanceRuntimeElapsedFx";
import { readItemLineUseUidFn } from "~/item-definition/fn/readItemLineUseUidFn";
import { holdItemMovementFx } from "~/item-interaction/fx/holdItemMovementFx";
import type { OutcomeSchema } from "~/outcome/schema/OutcomeSchema";
import { LineSchema } from "~/production-line/schema/LineSchema";
import { ProductionSchema } from "~/production/schema/ProductionSchema";
import { enqueueLineFx } from "~/production-job/fx/enqueueLineFx";
import { attemptImmediateLineFx } from "~/production-line/fx/attemptImmediateLineFx";
import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";

const locationFn = (x: number) => ({
	scope: "board" as const,
	space: readSpaceInstanceIdFn({
		spaceUid: "home",
	}),
	position: {
		x,
		y: 0,
	},
});
const move = {
	type: "move" as const,
	...constantOutcomeConditions,
};
const reroll = {
	type: "move-reroll" as const,
	...constantOutcomeConditions,
};
const configFn = (width: number) => {
	const config = createInteractionTestConfig({
		board: {
			width,
			height: 1,
		},
		rule: {
			uid: "unused",
			on: "apply",
			selector: {
				type: "item",
				itemUid: "target",
			},
			first: "dragged",
		},
	});
	delete config.items.source.interactions;
	config.items.source.moves = [
		"a",
		"b",
	].map((uid) => ({
		uid,
		title: uid,
		weight: 1,
		target: {
			type: "item" as const,
			itemUid: "target",
		},
	}));
	return config;
};
const attemptFx = (outcomes: readonly OutcomeSchema.Type[], seed = "profiles") =>
	modifyRuntimeFx((runtime) =>
		Effect.gen(function* () {
			const owner = runtime.items.find(({ id }) => id === "mover")!;
			const line = LineSchema.parse({
				uid: "attempt",
				title: "Attempt",
				...constantLineConditions,
				input: [],
				outcome: [
					{
						weight: 1,
						...constantOutcomeConditions,
						roll: [
							{
								type: "guaranteed",
								outcome: outcomes,
							},
						],
					},
				],
			});
			const applied: attemptImmediateLineFx.Result = yield* attemptImmediateLineFx({
				definitions: owner.item,
				subjectItemId: owner.id,
				origin: locationFn(0),
				candidates: [
					{
						line,
						weight: 1,
						executionUid: "attempt",
					},
				],
				randomSeed: seed,
				runtime,
			});
			return [
				applied,
				applied.runtime,
				applied.facts,
			] as const;
		}),
	);
const spawnFx = (targetX: number) =>
	Effect.gen(function* () {
		yield* spawnItemFx({
			id: "mover",
			itemUid: "source",
			location: locationFn(0),
		});
		yield* spawnItemFx({
			id: "goal",
			itemUid: "target",
			location: locationFn(targetX),
		});
	});

describe("Move profile ownership and atomic selection", () => {
	it("approaches another instance of its own definition only within its exact current Space", () => {
		const config = configFn(6);
		config.items.source.moves = config.items.source.moves?.map((profile) => ({
			...profile,
			target: {
				type: "item" as const,
				itemUid: "source",
			},
		}));
		const remote = {
			...locationFn(1),
			space: readSpaceInstanceIdFn({
				spaceUid: "remote",
			}),
		};
		Effect.runSync(
			Effect.gen(function* () {
				yield* spawnItemFx({
					id: "mover",
					itemUid: "source",
					location: locationFn(0),
				});
				yield* spawnItemFx({
					id: "local-twin",
					itemUid: "source",
					location: locationFn(5),
				});
				yield* spawnItemFx({
					id: "remote-twin",
					itemUid: "source",
					location: remote,
				});
				expect(
					(yield* attemptFx([
						move,
					])).type,
				).toBe("success");
				const runtime = yield* readRuntimeFx();
				expect(runtime.items.find(({ id }) => id === "mover")?.location).toEqual(
					locationFn(1),
				);
				expect(runtime.items.find(({ id }) => id === "remote-twin")?.location).toEqual(
					remote,
				);
			}).pipe(
				useGameFx({
					config,
				}),
			),
		);
	});

	it("treats another Item's in-flight delivery origin as claimed until delivery settles", () => {
		const config = configFn(3);
		config.items.target.lines = [
			LineSchema.parse({
				uid: "receive-fuel",
				title: "Receive fuel",
				...constantLineConditions,
				input: [
					{
						type: "materials",
						mode: "consume",
						quantity: {
							min: 1,
							max: 1,
						},
						query: {
							selector: {
								type: "item",
								itemUid: "output",
							},
							distance: "close",
						},
					},
				],
			}),
		];
		config.items.target.production = {
			maxQueueSize: 1,
			lines: [
				ProductionSchema.parse({
					uid: "receive-fuel-use",
					lineUid: "receive-fuel",
					runtimeMs: 100,
					show: "condition:always",
					hide: "condition:never",
				}),
			],
		};
		Effect.runSync(
			Effect.gen(function* () {
				yield* spawnFx(2);
				yield* spawnItemFx({
					id: "fuel",
					itemUid: "output",
					location: locationFn(1),
				});
				yield* enqueueLineFx({
					ownerItemId: "goal",
					executionUid: readItemLineUseUidFn({
						type: "production",
						uid: "receive-fuel-use",
					}),
				});
				yield* advanceRuntimeElapsedFx({
					elapsedMs: 100,
				});
				const delivering = yield* readRuntimeFx();
				expect(delivering.items.find(({ id }) => id === "fuel")?.location).toMatchObject({
					scope: "delivery",
					origin: locationFn(1),
				});
				const blocked: attemptImmediateLineFx.Result = yield* attemptFx([
					move,
				]);
				expect(blocked.type).toBe("block");
				const chosen = blocked.runtime.items.find(
					({ id }) => id === "mover",
				)?.selectedMoveUid;
				expect(chosen).toMatch(/^[ab]$/);
				expect(blocked.runtime.items.find(({ id }) => id === "mover")?.location).toEqual(
					locationFn(0),
				);
				yield* advanceRuntimeElapsedFx({
					elapsedMs: 3000,
				});
				expect(
					(yield* attemptFx([
						move,
					])).type,
				).toBe("success");
				const moved = (yield* readRuntimeFx()).items.find(({ id }) => id === "mover");
				expect(moved?.location).toEqual(locationFn(1));
				expect(moved?.selectedMoveUid).toBe(chosen);
			}).pipe(
				useGameFx({
					config,
				}),
			),
		);
	});

	it("retains its automatic choice, isolates an explicit invocation and rerolls without a step", () =>
		Effect.runSync(
			Effect.gen(function* () {
				yield* spawnFx(5);
				expect(
					(yield* attemptFx([
						move,
					])).type,
				).toBe("success");
				const first = (yield* readRuntimeFx()).items.find(({ id }) => id === "mover")!;
				expect(first.selectedMoveUid).toMatch(/^[ab]$/);
				expect(first.location).toEqual(locationFn(1));
				yield* attemptFx(
					[
						move,
					],
					"different attempt",
				);
				expect(
					(yield* readRuntimeFx()).items.find(({ id }) => id === "mover")
						?.selectedMoveUid,
				).toBe(first.selectedMoveUid);
				yield* attemptFx([
					{
						...move,
						moveUid: first.selectedMoveUid === "a" ? "b" : "a",
					},
				]);
				const explicit = (yield* readRuntimeFx()).items.find(({ id }) => id === "mover")!;
				expect(explicit.location).toEqual(locationFn(3));
				expect(explicit.selectedMoveUid).toBe(first.selectedMoveUid);
				yield* attemptFx([
					reroll,
				]);
				const cleared = (yield* readRuntimeFx()).items.find(({ id }) => id === "mover")!;
				expect(cleared.location).toEqual(explicit.location);
				expect(cleared.selectedMoveUid).toBeUndefined();
				yield* attemptFx([
					move,
				]);
				expect(
					(yield* readRuntimeFx()).items.find(({ id }) => id === "mover")
						?.selectedMoveUid,
				).toMatch(/^[ab]$/);
			}).pipe(
				useGameFx({
					config: configFn(6),
				}),
			),
		));

	it("retains only a directly blocked selection and rolls back successful sibling selection and Reroll barriers", () => {
		for (const scenario of [
			{
				targetX: 1,
				outcomes: [
					move,
				],
				retain: true,
			},
			{
				targetX: 2,
				outcomes: [
					move,
					{
						type: "item" as const,
						subject: "item" as const,
						placement: "drop" as const,
						itemUid: "output",
						quantity: {
							min: 5,
							max: 5,
						},
						...constantOutcomeConditions,
					},
				],
				retain: false,
			},
			{
				targetX: 2,
				outcomes: [
					move,
					reroll,
					move,
				],
				retain: false,
			},
		])
			Effect.runSync(
				Effect.gen(function* () {
					yield* spawnFx(scenario.targetX);
					const result: attemptImmediateLineFx.Result = yield* attemptFx(
						scenario.outcomes,
					);
					expect(result.type).toBe("block");
					expect(result.facts).toEqual([]);
					const mover = result.runtime.items.find(({ id }) => id === "mover")!;
					expect(mover.location).toEqual(locationFn(0));
					expect(mover.selectedMoveUid !== undefined).toBe(scenario.retain);
					expect(result.runtime.items.some(({ item }) => item.uid === "output")).toBe(
						false,
					);
				}).pipe(
					useGameFx({
						config: configFn(scenario.targetX + 1),
					}),
				),
			);
	});

	it("blocks a held Self before selection and prevents later sibling effects", () =>
		Effect.runSync(
			Effect.gen(function* () {
				yield* spawnFx(2);
				const source = yield* readBoardRuntimeItemByIdFx({
					itemId: "mover",
					runtime: yield* readRuntimeFx(),
				});
				yield* holdItemMovementFx({
					itemId: source.id,
					itemUid: source.item.uid,
					location: source.location,
				});
				const before = yield* readRuntimeFx();
				const result: attemptImmediateLineFx.Result = yield* attemptFx([
					move,
					{
						type: "remove",
						...constantOutcomeConditions,
					},
				]);
				expect(result.type).toBe("block");
				expect(result.runtime).toBe(before);
				expect(result.facts).toEqual([]);
				expect(
					result.runtime.items.find(({ id }) => id === "mover")?.selectedMoveUid,
				).toBeUndefined();
			}).pipe(
				useGameFx({
					config: configFn(3),
				}),
			),
		));
});
