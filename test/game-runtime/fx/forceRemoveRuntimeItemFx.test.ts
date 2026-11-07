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
	Effect.runSync(
		Effect.gen(function* () {
			expect(
				(yield* checkRuntimeFx({
					runtime,
				})).issues,
			).toEqual([]);
			const result = yield* forceRemoveRuntimeItemFx({
				item: owner,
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
			expect(result.runtime.jobQueue).toEqual([]);
			expect(result.runtime.defaultProductionByOwnerItemId).toEqual({
				[survivor.id]: "line:forge:run",
			});
			expect(result.facts).toContainEqual(
				expect.objectContaining({
					type: "job:aborted",
					jobId: "job",
					ownerItemId: owner.id,
					reason: "owner-removed",
				}),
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
