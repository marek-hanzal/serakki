import { Effect } from "effect";
import { describe, expect, it, vi } from "vitest";
import * as Condition from "~/condition/fx/evaluateConditionFx";
import { RuntimeItemIndexFx } from "~/game-runtime/context/RuntimeItemIndexFx";
import { createRuntimeItemIndexFx } from "~/game-runtime/fx/createRuntimeItemIndexFx";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import { applyLockOutcomeFx } from "~/outcome/fx/applyLockOutcomeFx";
import { applyOutcomeFx } from "~/outcome/fx/applyOutcomeFx";
import { readLineSelectionPoolUidFn } from "~/production-line/fn/readLineSelectionPoolUidFn";
import { setLineSelectionLockFx } from "~/production-line/fx/setLineSelectionLockFx";
import { useGameFx } from "~test/support/useGameFx";
import {
	attemptFx,
	commitAttemptFx,
	configFn,
	locationFn,
	poolFn,
	spawnMarkerFx,
	spawnOwnerFx,
} from "./LineSelectionLock.test/fixture";

describe("Line selection Lock", () => {
	it("keeps each consumer pool and owner independent while ordinary Outcomes run again", () => {
		let unlockEvaluations = 0;
		const evaluateFx = Condition.evaluateConditionFx;
		const spy = vi.spyOn(Condition, "evaluateConditionFx").mockImplementation((props) =>
			evaluateFx(props).pipe(
				Effect.tap(() =>
					Effect.sync(() => {
						if (props.conditionUid === "permit") unlockEvaluations++;
					}),
				),
			),
		);
		try {
			Effect.runSync(
				Effect.gen(function* () {
					yield* spawnOwnerFx();
					yield* spawnOwnerFx("other", 2);
					const before = yield* readRuntimeFx();
					const first = yield* attemptFx(before);
					expect(unlockEvaluations).toBe(1);
					const second = yield* attemptFx(first.runtime);
					expect(unlockEvaluations).toBe(2);
					expect(second.runtime.items[0].counters?.count.value).toBe(2);
					const interval = readLineSelectionPoolUidFn({
						type: "interval",
					});
					expect(second.runtime.items[0].lineSelectionLocks?.[interval]).toEqual({
						lineUid: "a",
						unlockConditionUid: "permit",
					});
					let runtime = second.runtime;
					const sources = [
						{
							type: "lifetime" as const,
							lineUid: "lifetime:b",
						},
						{
							type: "reaction" as const,
							lineUid: "reaction:b",
							uid: "r1",
						},
						{
							type: "reaction" as const,
							lineUid: "reaction:b",
							uid: "r2",
						},
						{
							type: "interaction" as const,
							uid: "interaction",
							branch: "dragged" as const,
							lineUid: "interaction:a",
						},
						{
							type: "interaction" as const,
							uid: "interaction",
							branch: "target" as const,
							lineUid: "interaction:b",
						},
					];
					for (const { lineUid, ...source } of sources)
						runtime = yield* applyLockOutcomeFx({
							runtime,
							outcome: {
								type: "lock",
								pool: poolFn(source),
								lineUid,
								unlockConditionUid: "condition:nighttime",
							},
						});
					expect(Object.keys(runtime.items[0].lineSelectionLocks ?? {})).toHaveLength(6);
					expect(runtime.items[0].lineSelectionLocks?.[interval]?.lineUid).toBe("a");
					expect(runtime.items[1].lineSelectionLocks).toBeUndefined();
				}).pipe(
					useGameFx({
						config: configFn(),
					}),
				),
			);
		} finally {
			spy.mockRestore();
		}
	});

	it("holds an unavailable Line without fallback and unlocks before checking its failed gates", () =>
		Effect.runSync(
			Effect.gen(function* () {
				yield* spawnOwnerFx();
				yield* commitAttemptFx();
				yield* spawnMarkerFx("blocker");
				const blocked = yield* readRuntimeFx();
				const waiting = yield* attemptFx(blocked);
				expect(waiting.runtime).toBe(blocked);
				expect(waiting.facts).toEqual([]);
				yield* spawnMarkerFx("output", 7);
				const unlocked = yield* readRuntimeFx();
				const next = yield* attemptFx(unlocked);
				expect(next.runtime.items[0].counters?.count.value).toBe(2);
				expect(next.runtime.items[0].lineSelectionLocks).toBeUndefined();
			}).pipe(
				useGameFx({
					config: configFn(),
				}),
			),
		));

	it.each([
		false,
		true,
	])(
		"retains exact no-op references and shares topology before/after lazy preparation (%s)",
		(prepared) =>
			Effect.runSync(
				Effect.gen(function* () {
					yield* spawnOwnerFx();
					const before = yield* readRuntimeFx();
					const index = yield* createRuntimeItemIndexFx();
					if (prepared) index.readPopulationFn(before.items);
					const outcome = {
						type: "lock" as const,
						pool: poolFn(),
						lineUid: "a",
						unlockConditionUid: "permit",
					};
					const locked = yield* applyLockOutcomeFx({
						runtime: before,
						outcome,
					}).pipe(Effect.provideService(RuntimeItemIndexFx, index));
					expect(locked.items[0].schedule).toBe(before.items[0].schedule);
					expect(index.readPopulationFn(locked.items)).toBe(
						index.readPopulationFn(before.items),
					);
					for (let attempt = 0; attempt < 8; attempt++) {
						const repeated = yield* applyOutcomeFx({
							runtime: locked,
							origin: locationFn(),
							outcome,
						});
						expect(repeated).toEqual({
							type: "noop",
							runtime: locked,
							effects: [],
						});
						if (repeated.type !== "block") expect(repeated.runtime).toBe(locked);
					}
					expect(locked.items[0].revision).not.toBe(before.items[0].revision);
					const cleared = yield* setLineSelectionLockFx({
						pool: poolFn(),
						runtime: locked,
					}).pipe(Effect.provideService(RuntimeItemIndexFx, index));
					expect(cleared.items[0].lineSelectionLocks).toBeUndefined();
					expect(cleared.items[0].schedule).toBe(before.items[0].schedule);
					expect(index.readPopulationFn(cleared.items)).toBe(
						index.readPopulationFn(before.items),
					);
					expect(index.findSlotFn(cleared.items, "owner")).toBe(0);
					const reacquired = yield* applyLockOutcomeFx({
						runtime: cleared,
						outcome,
					});
					expect(
						yield* setLineSelectionLockFx({
							pool: poolFn(),
							expected:
								locked.items[0].lineSelectionLocks?.[
									readLineSelectionPoolUidFn(outcome.pool.source)
								],
							runtime: reacquired,
						}),
					).toBe(reacquired);
				}).pipe(
					useGameFx({
						config: configFn(),
					}),
				),
			),
	);
});
