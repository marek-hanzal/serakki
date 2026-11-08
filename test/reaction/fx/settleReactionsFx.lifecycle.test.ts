import { Effect } from "effect";
import { RuntimeIdentityFx } from "~/runtime-identity/context/RuntimeIdentityFx";
import { expect, it } from "vitest";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import { fromRuntimeFn } from "~/game-persistence/fn/fromRuntimeFn";
import { fromStateFx } from "~/game-persistence/fx/fromStateFx";
import { projectCommittedEngineFactsFn } from "~/game-event/fn/projectCommittedEngineFactsFn";
import { settleReactionsFx } from "~/reaction/fx/settleReactionsFx";
import { spawnItemFx } from "~test/support/spawnItemFx";
import { useGameFx } from "~test/support/useGameFx";
import { timeConditions } from "~test/condition/support/timeConditions";
import {
	conditionFn,
	counterRuleFn,
	createReactionChanceConfigFn,
	createReactionConfigFn,
	locationFn,
	setCounterFn,
	valueFn,
} from "./settleReactionsFx.test/fixture";

// Fresh identities own fresh Reaction streams; save/load preserves a surviving identity.
it("starts fresh Reaction randomness after same-definition Replace and preserves the survivor through load", () => {
	const config = createReactionChanceConfigFn();
	let entropy = 0;
	Effect.runSync(
		Effect.gen(function* () {
			yield* spawnItemFx({
				id: "chance:1",
				itemUid: "source",
				location: locationFn(0),
			});
			const seed = yield* readRuntimeFx();
			const settled = yield* settleReactionsFx(seed);
			expect(settled.limited).toBe(false);
			expect(settled.attempts).toBeGreaterThan(1);
			const owner = settled.runtime.items.find(({ item }) => item.uid === "source");
			if (owner === undefined) throw new Error("Expected the surviving fresh identity.");
			expect(owner.id).not.toBe("chance:1");
			expect(owner?.item.uid).toBe("source");
			expect(owner.reactionSequence).toBe(1);
			expect(owner?.reactions?.watch).toEqual({
				status: "fired",
				sequence: 1,
			});
			const events = projectCommittedEngineFactsFn({
				previousRuntime: seed,
				runtime: settled.runtime,
				facts: settled.facts,
			});
			expect(events.filter((event) => event.type === "item:removed")).toHaveLength(
				settled.attempts - 1,
			);
			expect(events.filter((event) => event.type === "item:spawned")).toHaveLength(
				settled.attempts - 1,
			);
			const state = fromRuntimeFn({
				runtime: settled.runtime,
			});
			const hydrated = yield* fromStateFx({
				state,
			});
			expect(
				fromRuntimeFn({
					runtime: hydrated,
				}),
			).toEqual(state);
			expect((yield* settleReactionsFx(hydrated)).attempts).toBe(0);
		}).pipe(
			useGameFx({
				config,
			}),
			Effect.provideService(
				RuntimeIdentityFx,
				Effect.sync(() => `reaction-proof:${++entropy}`),
			),
		),
	);
});

// A direct sequence must distinguish an unavailable or blocked attempt from a completed activation.
it("retries the same direct Item Reaction after its gate opens and a blocked output can fit", () => {
	const gate = conditionFn(counterRuleFn("gate", 1), "allow");
	const config = createReactionConfigFn({
		width: 2,
		height: 1,
		source: {
			conditions: [
				...timeConditions.conditions,
				gate.condition,
			],
			reactions: [
				{
					uid: "watch",
					title: "Watch",
					conditionUid: "condition:daytime",
					type: "sequence",
					available: "allow",
					outcome: [
						{
							type: "counter",
							counterUid: "hits",
							delta: 1,
						},
						{
							type: "item",
							subject: "item",
							itemUid: "result",
							placement: "drop",
							quantity: {
								min: 1,
								max: 1,
							},
						},
					],
				},
			],
		},
	});
	Effect.runSync(
		Effect.gen(function* () {
			yield* spawnItemFx({
				id: "owner",
				itemUid: "source",
				location: locationFn(0),
			});
			yield* spawnItemFx({
				id: "blocker",
				itemUid: "target",
				location: locationFn(1),
			});
			const seed = yield* readRuntimeFx();
			const unavailable = yield* settleReactionsFx(setCounterFn(seed, "owner", "gate", 0));
			const blocked = yield* settleReactionsFx(
				setCounterFn(unavailable.runtime, "owner", "gate", 1),
			);
			for (const attempt of [
				unavailable,
				blocked,
			]) {
				expect(attempt.attempts).toBe(1);
				expect(attempt.facts).toEqual([]);
				expect(valueFn(attempt.runtime, "owner")).toBe(0);
				expect(
					attempt.runtime.items.find(({ id }) => id === "owner")?.reactions?.watch,
				).toEqual({
					status: "waiting",
					sequence: 1,
				});
			}
			const resumed = yield* fromStateFx({
				state: fromRuntimeFn({
					runtime: blocked.runtime,
				}),
			});
			const settled = yield* settleReactionsFx({
				...resumed,
				items: resumed.items.filter(({ id }) => id !== "blocker"),
			});
			expect(valueFn(settled.runtime, "owner")).toBe(1);
			expect(settled.runtime.items.filter(({ item }) => item.uid === "result")).toHaveLength(
				1,
			);
			expect(
				settled.runtime.items.find(({ id }) => id === "owner")?.reactions?.watch,
			).toEqual({
				status: "fired",
				sequence: 1,
			});
			expect((yield* settleReactionsFx(settled.runtime)).attempts).toBe(0);
		}).pipe(
			useGameFx({
				config,
			}),
		),
	);
});
