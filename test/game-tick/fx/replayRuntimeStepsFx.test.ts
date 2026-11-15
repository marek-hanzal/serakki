import { Effect } from "effect";
import { expect, it } from "vitest";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import { useGameFx } from "~test/support/useGameFx";
import { JobTestUids as U, createJobTestConfig } from "~test/production-job/support/jobTestConfig";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { modifyRuntimeFx } from "~/game-runtime/fx/modifyRuntimeFx";
import { CommittedTransitionsFx } from "~/game-runtime/context/CommittedTransitionsFx";
import { advanceRuntimeElapsedFx } from "~/game-tick/fx/advanceRuntimeElapsedFx";
import { spawnItemFx } from "~test/support/spawnItemFx";
import { startLineFx } from "~/production-job/fx/startLineFx";

it("omits a started Job erased by a Space reset in a later step of the same commit", () => {
	const base = createJobTestConfig();
	const config = GameConfigSchema.parse({
		...base,
		spaces: [
			...base.spaces,
			{
				uid: 201,
				title: "Empty",
				width: 10,
				height: 10,
				board: [],
				atmosphereUid: U.atmosphere,
			},
		],
		items: {
			...base.items,
			[U.forge]: {
				...base.items[U.forge],
				interval: [
					{
						uid: 211,
						intervalMs: 100,
						type: "sequence",
						outcome: [
							{
								type: "order",
								target: {
									type: "self",
								},
								productionUid: 301,
							},
						],
					},
				],
				production: {
					lines: [
						{
							uid: 301,
							title: "Reset",
							input: [],
							runtimeMs: 1000,
							outcome: {
								type: "sequence",
								outcome: [
									{
										type: "space-reset",
										spaceUid: 201,
									},
								],
							},
						},
					],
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
			const job = yield* startLineFx({
				ownerItemId: owners[1].id,
				productionUid: 301,
			});
			yield* modifyRuntimeFx((runtime) =>
				Effect.succeed([
					undefined,
					{
						...runtime,
						jobs: [
							{
								...job,
								remainingMs: 200,
							},
						],
					},
				] as const),
			);
			yield* advanceRuntimeElapsedFx({
				elapsedMs: 200,
			});
			return {
				job,
				runtime: yield* readRuntimeFx(),
				transition: yield* (yield* CommittedTransitionsFx).read,
			};
		}).pipe(
			useGameFx({
				config,
			}),
		),
	);
	expect(result.runtime.items).toEqual([]);
	expect(result.transition.simulationElapsedMs).toBe(200);
	expect(result.transition.events).toContainEqual(
		expect.objectContaining({
			type: "job:completed",
			jobId: result.job.id,
		}),
	);
	expect(result.transition.events.some(({ type }) => type === "job:started")).toBe(false);
});
