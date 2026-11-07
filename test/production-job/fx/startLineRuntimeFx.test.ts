import { Effect } from "effect";
import { expect, it } from "vitest";
import { useGameFx } from "~test/support/useGameFx";
import { createJobTestConfig, prepareJobLineFx } from "~test/production-job/support/jobTestConfig";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import { setLineSelectionFx } from "~/production-job/fx/setLineSelectionFx";
import { startLineRuntimeFx } from "~/production-job/fx/startLineRuntimeFx";
import { completeJobTransitionFx } from "~/production-job/fx/completeJobTransitionFx";

it("keeps two owned recipes isolated through explicit atomic starts and completion", () => {
	const base = createJobTestConfig();
	const production = base.items.forge.production!;
	const first = production.lines[0];
	const slow = {
		...first,
		uid: "production:slow",
		runtimeMs: 3000,
	};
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
			yield* setLineSelectionFx({
				ownerItemId: "runtime:forge",
				selection: "default",
				productionUid: slow.uid,
			});
			const before = yield* readRuntimeFx();
			const { job, runtime, facts } = yield* startLineRuntimeFx({
				ownerItemId: "runtime:forge",
				productionUid: first.uid,
				runtime: before,
			});
			expect(job.durationMs).toBe(1000);
			expect(runtime.defaultProductionByOwnerItemId["runtime:forge"]).toBe(slow.uid);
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
			const next = yield* startLineRuntimeFx({
				ownerItemId: "runtime:forge",
				productionUid: slow.uid,
				runtime: completed.runtime,
			});
			expect(next.job.durationMs).toBe(3000);
			expect(next.runtime.items.filter(({ item }) => item.uid === "water")).toHaveLength(0);
			expect(before.items.filter(({ item }) => item.uid === "water")).toHaveLength(6);
		}).pipe(
			useGameFx({
				config,
			}),
		),
	);
});
