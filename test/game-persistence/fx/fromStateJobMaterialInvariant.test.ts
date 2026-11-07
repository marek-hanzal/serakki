import { Effect } from "effect";
import { expect, it } from "vitest";
import { fromRuntimeFn } from "~/game-persistence/fn/fromRuntimeFn";
import { fromStateFx } from "~/game-persistence/fx/fromStateFx";
import { StateSchema } from "~/game-persistence/schema/StateSchema";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import { readItemLineUseUidFn } from "~/item-definition/fn/readItemLineUseUidFn";
import { createJobTestConfig, prepareJobLineFx } from "~test/production-job/support/jobTestConfig";
import { startLineFx } from "~test/production-job/support/startLineTestFx";
import { useGameFx } from "~test/support/useGameFx";

it("hydrates paid work without retaining or revalidating spent material identities", () => {
	Effect.runSync(
		Effect.gen(function* () {
			yield* prepareJobLineFx();
			yield* startLineFx({
				ownerItemId: "runtime:forge",
				executionUid: readItemLineUseUidFn({
					type: "production",
					uid: "line:forge:run",
				}),
			});
			const started = yield* readRuntimeFx();
			const state = StateSchema.parse(
				JSON.parse(
					JSON.stringify(
						fromRuntimeFn({
							runtime: started,
						}),
					),
				),
			);
			expect(state.jobs).toHaveLength(1);
			expect(state.items.filter(({ itemUid }) => itemUid === "water")).toHaveLength(3);
			expect(state.items).toHaveLength(6);
			const hydrated = yield* fromStateFx({
				state,
			});
			expect(hydrated.jobs).toEqual(started.jobs);
			expect(
				fromRuntimeFn({
					runtime: hydrated,
				}),
			).toEqual(state);
		}).pipe(
			useGameFx({
				config: createJobTestConfig(),
			}),
		),
	);
});
