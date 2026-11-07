import { readTimerLinesFn } from "~/item-schedule/fn/readTimerLinesFn";
import { Effect } from "effect";
import { describe, expect, it } from "vitest";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import { applyLockOutcomeFx } from "~/outcome/fx/applyLockOutcomeFx";
import { fromRuntimeFn } from "~/game-persistence/fn/fromRuntimeFn";
import { fromStateFx } from "~/game-persistence/fx/fromStateFx";
import { useGameFx } from "~test/support/useGameFx";
import { spawnItemFx } from "~test/support/spawnItemFx";

import {
	attemptFx,
	configFn,
	count,
	lineFn,
	locationFn,
	lockFn,
	poolFn,
	spawnFn,
	spawnMarkerFx,
	spawnOwnerFx,
} from "./LineSelectionLock.test/fixture";

describe("atomic Line selection locks", () => {
	it.each([
		false,
		true,
	])("rolls back nested Move-contact Outcomes and lock changes together (%s)", (unlock) => {
		const config = configFn({
			a: [
				{
					type: "move",
					target: {
						type: "item",
						itemUid: "target",
					},
				},
				spawnFn("output", 20),
			],
		});
		config.items.source.interactions = [
			{
				uid: "contact",
				on: "apply",
				selector: {
					type: "item",
					itemUid: "target",
				},
				dragged: [
					{
						...lineFn("contact", [
							lockFn("condition:nighttime"),
							count,
						]),
						weight: 1,
					},
				],
			},
		];
		Effect.runSync(
			Effect.gen(function* () {
				yield* spawnOwnerFx();
				yield* spawnItemFx({
					id: "partner",
					itemUid: "target",
					location: locationFn(1),
				});
				const before = unlock
					? yield* applyLockOutcomeFx({
							runtime: yield* readRuntimeFx(),
							outcome: {
								type: "lock",
								pool: poolFn({
									type: "interaction",
									uid: "contact",
									branch: "dragged",
								}),
								lineUid: "contact",
								unlockConditionUid: "condition:daytime",
							},
						})
					: yield* readRuntimeFx();
				const applied = yield* attemptFx(before);
				expect(applied.runtime).toBe(before);
				expect(applied.runtime.items[0].counters).toEqual(before.items[0].counters);
				expect(applied.runtime.items[0].interactionSequence).toBeUndefined();
				expect(applied.runtime.items[0].location).toEqual(before.items[0].location);
				expect(applied.facts).toEqual([]);
			}).pipe(
				useGameFx({
					config,
				}),
			),
		);
	});
	it.each([
		"later-block",
		"conflict",
	])("discards a new lock and sibling changes on %s", (failure) =>
		Effect.runSync(
			Effect.gen(function* () {
				yield* spawnOwnerFx();
				const before = yield* readRuntimeFx();
				const applied = yield* attemptFx(before);
				expect(applied.runtime).toBe(before);
				expect(applied.facts).toEqual([]);
			}).pipe(
				useGameFx({
					config: configFn({
						a: [
							count,
							lockFn(),
							failure === "conflict"
								? lockFn("condition:nighttime")
								: spawnFn("output", 20),
						],
					}),
				}),
			),
		),
	);

	it.each([
		"blocked",
		"unavailable",
	])("restores old Locks on %s replacement, save/load and retry", (failure) => {
		const config = configFn({
			b: [
				count,
				lockFn("condition:nighttime"),
				spawnFn("output:a", 13),
			],
		});
		if (failure === "unavailable") {
			const line = readTimerLinesFn(config.items.source, "interval")?.[1];
			if (line === undefined) throw new Error("Missing locked Line");
			line.available = "not-permitted";
		}
		Effect.runSync(
			Effect.gen(function* () {
				yield* spawnOwnerFx();
				yield* spawnMarkerFx("blocker");
				yield* spawnMarkerFx("output", 7);
				yield* spawnMarkerFx("target", 5);
				const before = yield* applyLockOutcomeFx({
					runtime: yield* readRuntimeFx(),
					outcome: {
						type: "lock",
						pool: poolFn(),
						lineUid: "a",
						unlockConditionUid: "permit",
					},
				});
				const applied = yield* attemptFx(before);
				expect(applied.runtime).toBe(before);
				expect(applied.runtime.items[0].counters).toEqual(before.items[0].counters);
				expect(applied.runtime.items).toHaveLength(before.items.length);
				expect(applied.facts).toEqual([]);
				const hydrated = yield* fromStateFx({
					state: fromRuntimeFn({
						runtime: applied.runtime,
					}),
				});
				const next = yield* attemptFx({
					...hydrated,
					items: hydrated.items.filter(({ item }) => item.uid !== "output"),
				});
				expect(next.runtime.items[0].counters?.count.value).toBe(0);
				expect(next.runtime.items[0].lineSelectionLocks).toEqual(
					before.items[0].lineSelectionLocks,
				);
				if (failure === "unavailable") return;
				const permitted = {
					...hydrated,
					items: hydrated.items.filter(({ item }) => item.uid !== "target"),
				};
				const completed = yield* attemptFx(permitted);
				expect(completed.runtime.items[0].counters?.count.value).toBe(1);
				expect(Object.values(completed.runtime.items[0].lineSelectionLocks ?? {})).toEqual([
					{
						lineUid: "b",
						unlockConditionUid: "condition:nighttime",
					},
				]);
			}).pipe(
				useGameFx({
					config,
				}),
			),
		);
	});

	it("checks initial unlock against pinned facts and stores nothing when already true", () =>
		Effect.runSync(
			Effect.gen(function* () {
				yield* spawnOwnerFx();
				const first = yield* attemptFx(yield* readRuntimeFx());
				expect(first.runtime.items.some(({ item }) => item.uid === "output")).toBe(true);
				expect(first.runtime.items[0].lineSelectionLocks).toBeDefined();
				const second = yield* attemptFx(first.runtime);
				expect(second.runtime.items[0].lineSelectionLocks).toBeUndefined();
			}).pipe(
				useGameFx({
					config: configFn({
						a: [
							spawnFn("output"),
							lockFn(),
						],
					}),
				}),
			),
		));
});
