import { Effect } from "effect";
import { expect, it } from "vitest";
import { useGameFx } from "~test/support/useGameFx";
import {
	createJobTestConfig,
	prepareJobLineFx,
	JobTestUids as U,
} from "~test/production-job/support/jobTestConfig";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";

import { startLineRuntimeFx } from "~/production-job/fx/startLineRuntimeFx";
import { completeJobTransitionFx } from "~/production-job/fx/completeJobTransitionFx";

it("keeps two owned recipes isolated through explicit atomic starts and completion", () => {
	const base = createJobTestConfig();
	const production = base.items[U.forge].production!;
	const first = production.lines[0];
	const slow = {
		...first,
		uid: U.slowLine,
		runtimeMs: 3000,
	};
	const config = GameConfigSchema.parse({
		...base,
		items: {
			...base.items,
			[U.forge]: {
				...base.items[U.forge],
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
			const owner = yield* prepareJobLineFx();
			const before = yield* readRuntimeFx();
			const { job, runtime, facts } = yield* startLineRuntimeFx({
				ownerItemId: owner.id,
				productionUid: first.uid,
				runtime: before,
			});
			expect(job.durationMs).toBe(1000);
			expect(runtime.items.filter(({ item }) => item.uid === U.water)).toHaveLength(3);
			expect(facts.filter(({ type }) => type === "item:consumed")).toHaveLength(3);
			for (const tool of before.items.filter(({ item }) => item.uid === U.tool))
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
				ownerItemId: owner.id,
				productionUid: slow.uid,
				runtime: completed.runtime,
			});
			expect(next.job.durationMs).toBe(3000);
			expect(next.runtime.items.filter(({ item }) => item.uid === U.water)).toHaveLength(0);
			expect(before.items.filter(({ item }) => item.uid === U.water)).toHaveLength(6);
		}).pipe(
			useGameFx({
				config,
			}),
		),
	);
});
