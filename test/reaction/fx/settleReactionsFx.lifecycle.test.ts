import { Effect } from "effect";
import { RuntimeIdentityFx } from "~/runtime-identity/context/RuntimeIdentityFx";
import { expect, it } from "vitest";
import { ItemStackFx } from "~/item-stack/context/ItemStackFx";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import { fromRuntimeFn } from "~/game-persistence/fn/fromRuntimeFn";
import { fromStateFx } from "~/game-persistence/fx/fromStateFx";
import { projectCommittedEngineFactsFn } from "~/game-event/fn/projectCommittedEngineFactsFn";
import { settleReactionsFx } from "~/reaction/fx/settleReactionsFx";
import { spawnItemFx } from "~test/support/spawnItemFx";
import { useGameFx } from "~test/support/useGameFx";
import { createReactionChanceConfigFn, locationFn } from "./settleReactionsFx.test/fixture";

// Fresh identities own fresh Reaction streams; save/load and sleep preserve a surviving identity.
it("starts fresh Reaction randomness after same-definition Replace and preserves the survivor through load and Stack/Restore", () => {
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
			expect(events.filter((event) => event.type === "item:merged")).toHaveLength(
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
			const stack = yield* ItemStackFx;
			const stacked = yield* stack.applyFx({
				ownerItemId: owner.id,
				itemUid: "target",
				type: "stack",
				runtime: hydrated,
			});
			expect(stacked.activatedItemId).toBeDefined();
			const sleeping = yield* settleReactionsFx(stacked.runtime);
			expect(sleeping.attempts).toBe(0);
			if (stacked.activatedItemId === undefined) return;
			const restored = yield* stack.applyFx({
				ownerItemId: stacked.activatedItemId,
				type: "restore",
				runtime: sleeping.runtime,
			});
			expect((yield* settleReactionsFx(restored.runtime)).attempts).toBe(0);
			expect(restored.runtime.items.find(({ id }) => id === owner.id)?.reactionSequence).toBe(
				1,
			);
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
