import { GameRuntimeLayerFx } from "~/game-runtime/layer/GameRuntimeLayerFx";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { Effect } from "effect";
import { expect, it } from "vitest";
import { checkRuntimeFx } from "~/game-runtime/fx/checkRuntimeFx";
import { forceRemoveRuntimeItemFx } from "~/game-runtime/fx/forceRemoveRuntimeItemFx";
import { boardFn, fixtureFn } from "./forceRemoveRuntimeItemFx.test/fixture";

it("removes the exact owner and its paid work/intent without disturbing surviving stateful Board identities", () => {
	const { config, runtime, owner, survivor, peer } = fixtureFn();
	const before = structuredClone(runtime);
	const terminal = {
		...owner,
		interactionSequence: 8,
	};
	Effect.runSync(
		Effect.gen(function* () {
			expect(
				(yield* checkRuntimeFx({
					runtime,
				})).issues,
			).toEqual([]);
			const result = yield* forceRemoveRuntimeItemFx({
				item: terminal,
				origin: boardFn(0),
				runtime,
			});
			expect(result.runtime.items).toEqual([
				survivor,
				peer,
			]);
			expect(result.runtime.items[0]).toBe(survivor);
			expect(result.runtime.items[1]).toBe(peer);
			expect(result.runtime.jobs).toEqual([]);
			expect(result.facts).toEqual([
				{
					type: "job:aborted",
					space: owner.location.space,
					jobId: "job",
					ownerItemId: owner.id,
					itemUid: owner.item.uid,
					productionUid: "line:forge:run",
					reason: "owner-removed",
				},
				{
					type: "item:removed",
					snapshot: terminal,
				},
			]);
			expect(result.facts.find((fact) => fact.type === "item:removed")?.snapshot).toBe(
				terminal,
			);
			expect(
				(yield* checkRuntimeFx({
					runtime: result.runtime,
				})).issues,
			).toEqual([]);
			expect(runtime).toEqual(before);
		}).pipe(
			Effect.provide(
				GameRuntimeLayerFx({
					config: prepareGameConfigFn(config),
					initialRuntime: runtime,
				}),
			),
		),
	);
});
