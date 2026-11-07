import { Effect } from "effect";
import { describe, expect, it } from "vitest";
import { readItemLineUseUidFn } from "~/item-definition/fn/readItemLineUseUidFn";
import { useGameFx } from "~test/support/useGameFx";
import { createJobTestConfig, prepareJobLineFx } from "~test/production-job/support/jobTestConfig";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import { enqueueLineFx } from "~/production-job/fx/enqueueLineFx";
import { setLineSelectionFx } from "~/production-job/fx/setLineSelectionFx";
import { startLineRuntimeFx } from "~/production-job/fx/startLineRuntimeFx";
import { completeJobTransitionFx } from "~/production-job/fx/completeJobTransitionFx";
import { advanceRuntimeStepFx } from "~/game-tick/fx/advanceRuntimeStepFx";

describe("startLineRuntimeFx", () => {
	it("keeps two owned Production recipes isolated through atomic start and completion", () => {
		const base = createJobTestConfig(4);
		const production = base.items.forge.production!;
		const first = production.lines[0];
		const slow = {
			...first,
			uid: "production:slow",
			runtimeMs: {
				base: 3000,
			},
		};
		const slowExecutionUid = readItemLineUseUidFn({
			type: "production",
			uid: slow.uid,
		});
		const config = GameConfigSchema.parse({
			...base,
			items: {
				...base.items,
				forge: {
					...base.items.forge,
					production: {
						...production,
						lines: [
							first,
							slow,
						],
					},
				},
			},
		});
		Effect.runSync(
			Effect.gen(function* () {
				yield* prepareJobLineFx();
				const pending = yield* enqueueLineFx({
					ownerItemId: "runtime:forge",
					executionUid: slowExecutionUid,
				});
				yield* setLineSelectionFx({
					ownerItemId: "runtime:forge",
					selection: "default",
					productionUid: slow.uid,
				});
				const before = yield* readRuntimeFx();
				const [job, runtime, facts] = yield* startLineRuntimeFx({
					ownerItemId: "runtime:forge",
					executionUid: readItemLineUseUidFn({
						type: "production",
						uid: first.uid,
					}),
					runtime: before,
				});
				expect(job).toMatchObject({
					durationMs: 1000,
				});
				expect(runtime.defaultProductionByOwnerItemId["runtime:forge"]).toBe(slow.uid);
				expect(runtime.jobQueue).toEqual([
					pending,
				]);
				expect(runtime.items.filter(({ item }) => item.uid === "water")).toHaveLength(3);
				expect(facts.filter(({ type }) => type === "item:consumed")).toHaveLength(3);
				for (const tool of before.items.filter(({ item }) => item.uid === "tool"))
					expect(runtime.items.find(({ id }) => id === tool.id)).toBe(tool);
				const completed = yield* completeJobTransitionFx({
					jobId: job.id,
					runtime: {
						...runtime,
						jobs: [
							{
								...job,
								remainingMs: 0,
							},
						],
					},
				});
				expect(completed.runtime.jobs).toEqual([]);
				expect(completed.runtime.items).toEqual(runtime.items);
				expect(completed.facts).toEqual([]);
				const next = yield* advanceRuntimeStepFx(completed.runtime);
				expect(next.runtime.jobs).toMatchObject([
					{
						executionUid: slowExecutionUid,
						durationMs: 3000,
						remainingMs: 3000,
					},
				]);
				expect(next.runtime.jobQueue).toEqual([]);
				expect(next.runtime.items.filter(({ item }) => item.uid === "water")).toHaveLength(
					0,
				);
				expect(before.items.filter(({ item }) => item.uid === "water")).toHaveLength(6);
			}).pipe(
				useGameFx({
					config,
				}),
			),
		);
	});
});
