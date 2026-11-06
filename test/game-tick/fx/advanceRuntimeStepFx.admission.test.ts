import { timeConditions } from "~test/condition/support/timeConditions";
import { Effect } from "effect";
import { expect, it } from "vitest";
import { useGameFx } from "~test/support/useGameFx";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { assertRuntimeFx } from "~/game-runtime/fx/assertRuntimeFx";
import { advanceRuntimeStepFx } from "~/game-tick/fx/advanceRuntimeStepFx";
import { readItemLineUseUidFn } from "~/item-definition/fn/readItemLineUseUidFn";
import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import {
	itemFn,
	prepareQueueFx,
	queueConfig,
	requestFn,
} from "./advanceRuntimeStepFx.queue.test/queueRuntime";

it("admits an arriving cohort at the boundary, settles instant work once, and ignores unrelated empty timers", () => {
	for (const durationMs of [
		0,
		1_000,
	]) {
		const observations = [
			false,
			true,
		].map((withInterval) => {
			const forge = queueConfig.items.forge!;
			const config = GameConfigSchema.parse({
				...queueConfig,
				items: {
					...queueConfig.items,
					forge: {
						...timeConditions,
						...forge,
						production: {
							...forge.production,
							lines: forge.production!.lines.map((line) => ({
								...line,
								runtimeMs: {
									base: durationMs,
								},
							})),
						},
						...(withInterval
							? {
									interval: {
										intervalMs: 100,
										lines: [],
									},
								}
							: {}),
					},
				},
			});
			return Effect.runSync(
				Effect.gen(function* () {
					const prepared = yield* prepareQueueFx(
						[
							{
								...requestFn("arriving", "line:water"),
								materialSelected: true,
							},
							requestFn("next", "line:later"),
						],
						[
							itemFn("water:arriving", "water", {
								scope: "delivery",
								phase: "outbound",
								generation: 0,
								origin: {
									scope: "board",
									space: readSpaceInstanceIdFn({
										spaceUid: "home",
									}),
									position: {
										x: 2,
										y: 0,
									},
								},
								target: {
									kind: "line-input",
									ownerItemId: "owner:a",
									executionUid: readItemLineUseUidFn({
										type: "production",
										uid: "line:water",
									}),
									inputIndex: 0,
								},
								remainingDurationMs: 100,
							}),
						],
					);
					const runtime = {
						...prepared,
						items: prepared.items.map((item) =>
							item.id !== "owner:a"
								? item
								: {
										...item,
										item: config.items.forge!,
										...(withInterval
											? {
													schedule: {
														remainingIntervalMs: 100,
														pulseSequence: 0,
													},
												}
											: {}),
									},
						),
					};
					yield* assertRuntimeFx({
						runtime,
					});
					const first = yield* advanceRuntimeStepFx(runtime);
					yield* assertRuntimeFx({
						runtime: first.runtime,
					});
					const second = yield* advanceRuntimeStepFx(first.runtime);
					yield* assertRuntimeFx({
						runtime: second.runtime,
					});
					return [
						first,
						second,
					].map(({ runtime, facts }) => ({
						remaining: runtime.jobs.map((job) => job.remainingMs),
						queue: runtime.jobQueue.map((request) => request.id),
						materialScopes: runtime.items
							.filter((item) => item.id === "water:arriving")
							.map((item) => item.location.scope),
						admitted: facts.filter((fact) => fact.type === "job:admitted").length,
						completed: facts.filter((fact) => fact.type === "job:completed").length,
					}));
				}).pipe(
					useGameFx({
						config,
					}),
				),
			);
		});
		expect(observations[1]).toEqual(observations[0]);
		expect(observations[0]).toEqual(
			durationMs === 0
				? [
						{
							remaining: [],
							queue: [
								"next",
							],
							materialScopes: [],
							admitted: 1,
							completed: 1,
						},
						{
							remaining: [],
							queue: [],
							materialScopes: [],
							admitted: 1,
							completed: 1,
						},
					]
				: [
						{
							remaining: [
								1_000,
							],
							queue: [
								"next",
							],
							materialScopes: [
								"job",
							],
							admitted: 1,
							completed: 0,
						},
						{
							remaining: [
								900,
							],
							queue: [
								"next",
							],
							materialScopes: [
								"job",
							],
							admitted: 0,
							completed: 0,
						},
					],
		);
	}
});
