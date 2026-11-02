import { Effect } from "effect";
import { describe, expect, it } from "vitest";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import { applyLockOutcomeFx } from "~/outcome/fx/applyLockOutcomeFx";
import { useGameFx } from "~test/support/useGameFx";
import { spawnItemFx } from "~test/support/spawnItemFx";
import { constantOutcomeConditions } from "~test/condition/support/constantConditions";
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
	it("rolls back nested Move-contact locks when a later outer result blocks", () => {
		const config = configFn({
			a: [
				{
					type: "move",
					target: {
						type: "item",
						itemUid: "target",
					},
					...constantOutcomeConditions,
				},
				spawnFn("output", 20),
			],
		});
		config.items.source.lines.push(
			lineFn("contact", [
				lockFn("condition:never"),
				count,
			]),
		);
		config.items.source.interactions = [
			{
				uid: "contact",
				on: "apply",
				selector: {
					type: "item",
					itemUid: "target",
				},
				first: "dragged",
				dragged: [
					{
						lineUid: "contact",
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
				const before = yield* readRuntimeFx();
				const applied = yield* attemptFx(before);
				expect(applied.runtime).toBe(before);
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
								? lockFn("condition:never")
								: spawnFn("output", 20),
						],
					}),
				}),
			),
		),
	);

	it("rolls back a prepared unlock when the replacement Line blocks", () =>
		Effect.runSync(
			Effect.gen(function* () {
				yield* spawnOwnerFx();
				yield* spawnMarkerFx("blocker");
				yield* spawnMarkerFx("output", 7);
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
				expect(applied.runtime.items[0].lineSelectionLocks).toEqual(
					before.items[0].lineSelectionLocks,
				);
			}).pipe(
				useGameFx({
					config: configFn({
						b: [
							count,
							lockFn(),
							spawnFn("output:a", 20),
						],
					}),
				}),
			),
		));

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
