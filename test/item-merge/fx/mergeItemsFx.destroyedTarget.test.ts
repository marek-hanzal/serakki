import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { Effect } from "effect";
import { expect, it } from "vitest";
import { useGameFx } from "~test/support/useGameFx";
import { createTestGameSession } from "~test/support/createTestGameSession";
import { guaranteedMergeOutput } from "~test/item-merge/support/createMergeTestConfig";
import { config, prepareFx } from "./mergeItemsFx.destroyedTarget.test/fixture";
import { CommittedTransitionsFx } from "~/game-runtime/context/CommittedTransitionsFx";
import { assertRuntimeFx } from "~/game-runtime/fx/assertRuntimeFx";
import { fromRuntimeFn } from "~/game-persistence/fn/fromRuntimeFn";
import { fromStateFx } from "~/game-persistence/fx/fromStateFx";
import { StateSchema } from "~/game-persistence/schema/StateSchema";
import { advanceRuntimeElapsedFx } from "~/game-tick/fx/advanceRuntimeElapsedFx";
import {
	constantLineConditions,
	constantOutcomeConditions,
} from "~test/condition/support/constantConditions";
import { LineSchema } from "~/production-line/schema/LineSchema";

it.each([
	"consume",
	"spend",
] as const)(
	"settles source %s destruction of its containing Inventory in operation order",
	(action) => {
		const current = structuredClone(config);
		current.spaces.find((space) => space.uid === "room")!.width = 4;
		current.items.source.units = {
			amount: 1,
			lines: [
				{
					lineUid: "remove",
					weight: 1,
				},
			],
		};
		current.items.source.lines.push(
			LineSchema.parse({
				...constantLineConditions,
				uid: "remove",
				title: "Remove",
				input: [],
				outcome: [
					{
						...constantOutcomeConditions,
						roll: [
							{
								type: "guaranteed",
								outcome: [
									{
										type: "remove",
										...constantOutcomeConditions,
									},
								],
							},
						],
					},
				],
			}),
		);
		current.items.source.merge = [
			{
				target: {
					type: "item",
					itemUid: "target",
				},
				action,
				effect: "replace",
				result: "output",
				outcome: guaranteedMergeOutput(),
			},
		];
		const result = Effect.runSync(
			Effect.gen(function* () {
				yield* prepareFx(current);
				const store = yield* CommittedTransitionsFx;
				const before = yield* store.read;
				yield* advanceRuntimeElapsedFx({
					elapsedMs: 100,
				});
				const after = yield* store.read;
				yield* assertRuntimeFx({
					runtime: after.runtime,
				});
				const state = StateSchema.parse(
					JSON.parse(
						JSON.stringify(
							fromRuntimeFn({
								runtime: after.runtime,
							}),
						),
					),
				);
				const hydrated = yield* fromStateFx({
					state,
				});
				return {
					before,
					after,
					hydrated,
				};
			}).pipe(
				useGameFx({
					config: current,
				}),
			),
		);
		expect(result.after.sequence).toBe(result.before.sequence + 1);
		expect(result.after.runtime.items.map((item) => item.id)).toEqual([
			"portal",
		]);
		expect(result.after.runtime.jobs).toEqual([]);
		expect(result.after.runtime.jobQueue).toEqual([]);
		expect(
			result.after.runtime.spaceUidByInstance[
				readSpaceInstanceIdFn({
					spaceUid: "room",
					ownerItemId: "moving",
				})
			],
		).toBeUndefined();
		expect(result.after.runtime.previousSpace).toBeUndefined();
		expect(result.after.runtime.currentSpace).toBe(
			readSpaceInstanceIdFn({
				spaceUid: "home",
			}),
		);
		expect(result.after.events.filter((event) => event.type === "item:merged")).toHaveLength(1);
		// The projection suppresses spawn effects destroyed in the same transaction.
		// The removed target still proves whether replacement ran before room teardown.
		expect(result.after.events.some((event) => event.type === "item:spawned")).toBe(false);
		const targetId = result.before.runtime.items.find((item) => item.item.uid === "target")!.id;
		expect(
			result.after.events.find(
				(event) => event.type === "item:removed" && event.snapshot.id === targetId,
			),
		).toMatchObject({
			snapshot: {
				item: {
					uid: action === "spend" ? "output" : "target",
				},
			},
		});
		expect(result.hydrated.items.map((item) => item.id)).toEqual([
			"portal",
		]);
	},
);

it("keeps a hydrated session alive when its queued Move destroys its own Inventory", async () => {
	const state = Effect.runSync(
		prepareFx(config).pipe(
			useGameFx({
				config,
			}),
		),
	);
	const session = await createTestGameSession({
		config: prepareGameConfigFn(config),
		state,
		tickIntervalMs: 5,
	});
	try {
		await expect
			.poll(
				() =>
					session.getFatalErrorFn() !== null ||
					!session.getSnapshotFn().items.some((item) => item.id === "moving"),
			)
			.toBe(true);
		expect(session.getFatalErrorFn()).toBeNull();
		expect(session.getSnapshotFn().items.map((item) => item.id)).toEqual([
			"portal",
		]);
	} finally {
		await Effect.runPromise(session.disposeWithoutSaveFx);
	}
});
