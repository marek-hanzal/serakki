import { Effect } from "effect";
import { expect, it } from "vitest";
import { useGameFx } from "~test/support/useGameFx";
import { createJobTestConfig, prepareJobLineFx } from "~test/production-job/support/jobTestConfig";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { readItemLineUseUidFn } from "~/item-definition/fn/readItemLineUseUidFn";
import { cancelItemJobFx } from "~/production-job/fx/cancelItemJobFx";
import { enqueueLineFx } from "~/production-job/fx/enqueueLineFx";
import { advanceRuntimeElapsedFx } from "~/game-tick/fx/advanceRuntimeElapsedFx";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import { CommittedTransitionsFx } from "~/game-runtime/context/CommittedTransitionsFx";
import {
	clearItemJobQueueConfig,
	clearItemJobQueueState,
} from "./clearItemJobQueueFx.test/fixture";

it("cancels exact paid work without refunding Counter or consumed material or cancelling pending intent", () => {
	const base = createJobTestConfig(3);
	const config = GameConfigSchema.parse({
		...base,
		items: {
			...base.items,
			forge: {
				...base.items.forge,
				counters: [
					{
						uid: "energy",
						title: "Energy",
						initial: 2,
						min: 0,
						max: 2,
					},
				],
				production: {
					...base.items.forge.production!,
					lines: base.items.forge.production!.lines.map((line) => ({
						...line,
						input: [
							...line.input,
							{
								type: "counter",
								target: {
									type: "self",
								},
								counterUid: "energy",
								cost: 1,
							},
						],
					})),
				},
			},
		},
	});
	Effect.runSync(
		Effect.gen(function* () {
			const owner = yield* prepareJobLineFx();
			const input = {
				ownerItemId: owner.id,
				executionUid: readItemLineUseUidFn({
					type: "production",
					uid: "line:forge:run",
				}),
			};
			yield* enqueueLineFx(input);
			yield* advanceRuntimeElapsedFx({
				elapsedMs: 100,
			});
			yield* enqueueLineFx(input);
			const before = yield* readRuntimeFx();
			const job = before.jobs[0];
			expect(before.items.find(({ id }) => id === owner.id)?.counters?.energy.value).toBe(1);
			expect(before.items.filter(({ item }) => item.uid === "water")).toHaveLength(3);
			expect(
				yield* cancelItemJobFx({
					ownerItemId: owner.id,
					jobId: job.id,
				}),
			).toBe(true);
			const after = yield* readRuntimeFx();
			expect(after.items).toEqual(before.items);
			expect(after.jobs).toEqual([]);
			expect(after.jobQueue).toEqual(before.jobQueue);
			const transition = yield* (yield* CommittedTransitionsFx).read;
			expect(transition.events).toContainEqual(
				expect.objectContaining({
					type: "job:aborted",
					jobId: job.id,
					ownerItemId: owner.id,
					reason: "player-cancelled",
				}),
			);
			expect(
				transition.events.some(
					({ type }) =>
						type === "job:completed" ||
						type === "item:consumed" ||
						type === "item:removed" ||
						type === "counter:changed",
				),
			).toBe(false);
		}).pipe(
			useGameFx({
				config,
			}),
		),
	);
});

it("ignores stale or foreign job identities instead of cancelling another active job", () => {
	Effect.runSync(
		Effect.gen(function* () {
			const before = yield* readRuntimeFx();
			expect(
				yield* cancelItemJobFx({
					ownerItemId: "runtime:forge:primary",
					jobId: "already-completed",
				}),
			).toBe(false);
			expect(
				yield* cancelItemJobFx({
					ownerItemId: "runtime:forge:other",
					jobId: "job:active",
				}),
			).toBe(false);
			expect(yield* readRuntimeFx()).toEqual(before);
		}).pipe(
			useGameFx({
				config: clearItemJobQueueConfig,
				state: clearItemJobQueueState,
			}),
		),
	);
});
