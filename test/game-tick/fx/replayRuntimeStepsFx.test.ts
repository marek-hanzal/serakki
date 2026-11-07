import { Effect } from "effect";
import { expect, it } from "vitest";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import { useGameFx } from "~test/support/useGameFx";
import { createJobTestConfig } from "~test/production-job/support/jobTestConfig";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { modifyRuntimeFx } from "~/game-runtime/fx/modifyRuntimeFx";
import { CommittedTransitionsFx } from "~/game-runtime/context/CommittedTransitionsFx";
import { advanceRuntimeElapsedFx } from "~/game-tick/fx/advanceRuntimeElapsedFx";
import { spawnItemFx } from "~test/support/spawnItemFx";
import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";

it("omits a started Job erased by a Space reset in a later step of the same commit", () => {
	const base = createJobTestConfig();
	const config = GameConfigSchema.parse({
		...base,
		spaces: [
			...base.spaces,
			{
				uid: "empty",
				title: "Empty",
				width: 10,
				height: 10,
				board: [],
				atmosphereUid: "atmosphere:default",
			},
		],
		items: {
			...base.items,
			forge: {
				...base.items.forge,
				interval: [
					{
						uid: "auto",
						intervalMs: 100,
						type: "sequence",
						outcome: [
							{
								type: "order",
								target: {
									type: "self",
								},
								productionUid: "work",
							},
						],
					},
				],
				production: {
					lines: [
						{
							uid: "work",
							title: "Reset",
							input: [],
							runtimeMs: 1000,
							outcome: {
								type: "sequence",
								outcome: [
									{
										type: "space-reset",
										spaceUid: "empty",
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
			for (const [index, id] of [
				"owner:a",
				"owner:b",
			].entries())
				yield* spawnItemFx({
					id,
					itemUid: "forge",
					location: {
						scope: "board",
						space: readSpaceInstanceIdFn({
							spaceUid: "home",
						}),
						position: {
							x: index,
							y: 0,
						},
					},
				});
			yield* modifyRuntimeFx((runtime) =>
				Effect.succeed([
					undefined,
					{
						...runtime,
						jobs: [
							{
								id: "job:b",
								ownerItemId: "owner:b",
								productionUid: "work",
								durationMs: 1000,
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
			jobId: "job:b",
		}),
	);
	expect(result.transition.events.some(({ type }) => type === "job:started")).toBe(false);
});
