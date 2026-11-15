import { Effect } from "effect";
import { expect, it } from "vitest";

import { useGameFx } from "~test/support/useGameFx";
import { spawnItemFx } from "~test/support/spawnItemFx";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { projectCommittedEngineFactsFn } from "~/game-event/fn/projectCommittedEngineFactsFn";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import { advanceRuntimeStepFx } from "~/game-tick/fx/advanceRuntimeStepFx";
import { startLineFx as startProductionLineFx } from "~/production-job/fx/startLineFx";
import { JobTestUids as U, createJobTestConfig } from "~test/production-job/support/jobTestConfig";

it("does not announce new work during a Space-reset completion", () => {
	const base = createJobTestConfig();
	const forge = base.items[U.forge]!;
	const config = GameConfigSchema.parse({
		...base,
		spaces: [
			...base.spaces,
			{
				atmosphereUid: U.atmosphere,
				uid: 201,
				title: "Empty",
				width: 5,
				height: 2,
				board: [],
			},
		],
		items: {
			...base.items,
			[U.forge]: {
				...forge,
				production: {
					...forge.production!,
					lines: forge.production!.lines.map((production) => ({
						...production,
						...forge.production!.lines[0],
						input: [],
						runWhile: undefined,
						outcome: {
							type: "roll-set",
							sets: [
								{
									type: "roll",
									weight: 1,
									roll: [
										{
											chance: 1,
											outcome: [
												{
													type: "space-reset",
													spaceUid: 201,
												},
											],
										},
									],
								},
							],
						},
						uid: production.uid,
					})),
				},
			},
		},
	});
	const result = Effect.runSync(
		Effect.gen(function* () {
			const owners = yield* Effect.forEach(
				[
					0,
					1,
				],
				(x) =>
					spawnItemFx({
						itemUid: U.forge,
						spaceUid: U.home,
						position: {
							x,
							y: 0,
						},
					}),
			);
			yield* startProductionLineFx({
				ownerItemId: owners[0].id,
				productionUid: U.line,
			});
			const job = yield* startProductionLineFx({
				ownerItemId: owners[1].id,
				productionUid: U.line,
			});
			const runtime = yield* readRuntimeFx();
			const before = {
				...runtime,
				jobs: [
					{
						...job,
						remainingMs: 0,
					},
				],
			};
			const step = yield* advanceRuntimeStepFx(before);
			return {
				job,
				runtime: step.runtime,
				events: projectCommittedEngineFactsFn({
					previousRuntime: before,
					runtime: step.runtime,
					facts: step.facts,
				}),
			};
		}).pipe(
			useGameFx({
				config,
			}),
		),
	);

	expect(result.runtime.jobs).toEqual([]);
	expect(result.runtime.items).toEqual([]);
	expect(result.events.some((event) => event.type === "space:reset")).toBe(true);
	expect(
		result.events.some(
			(event) => event.type === "job:completed" && event.jobId === result.job.id,
		),
	).toBe(true);
	expect(result.events.some((event) => event.type === "job:started")).toBe(false);
});
