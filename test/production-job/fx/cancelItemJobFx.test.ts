import { Effect } from "effect";
import { expect, it } from "vitest";
import { useGameFx } from "~test/support/useGameFx";
import { createJobTestConfig, prepareJobLineFx } from "~test/production-job/support/jobTestConfig";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { cancelItemJobFx } from "~/production-job/fx/cancelItemJobFx";
import { startLineFx as startProductionLineFx } from "~/production-job/fx/startLineFx";
import { advanceRuntimeElapsedFx } from "~/game-tick/fx/advanceRuntimeElapsedFx";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import { CommittedTransitionsFx } from "~/game-runtime/context/CommittedTransitionsFx";

it("cancels exact paid work without refunding consumed material or applying completion effects", () => {
	const base = createJobTestConfig();
	const config = GameConfigSchema.parse({
		...base,
		counters: [
			{
				uid: "energy",
				title: "Energy",
			},
		],
		items: {
			...base.items,
			forge: {
				...base.items.forge,
				counters: [
					{
						uid: "energy",
						initial: 2,
						min: 0,
						max: 2,
					},
				],
				production: {
					...base.items.forge.production!,
					lines: base.items.forge.production!.lines.map((line) => ({
						...line,
						outcome: {
							type: "sequence",
							outcome: [
								{
									type: "counter",
									counterUid: "energy",
									delta: -1,
								},
							],
						},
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
				productionUid: "line:forge:run",
			};
			yield* startProductionLineFx(input);
			yield* advanceRuntimeElapsedFx({
				elapsedMs: 100,
			});

			const before = yield* readRuntimeFx();
			const job = before.jobs[0];
			expect(before.items.find(({ id }) => id === owner.id)?.counters?.energy.value).toBe(2);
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
			const owner = yield* prepareJobLineFx();
			const job = yield* startProductionLineFx({
				ownerItemId: owner.id,
				productionUid: "line:forge:run",
			});
			const before = yield* readRuntimeFx();
			expect(
				yield* cancelItemJobFx({
					ownerItemId: owner.id,
					jobId: "already-completed",
				}),
			).toBe(false);
			expect(
				yield* cancelItemJobFx({
					ownerItemId: "other",
					jobId: job.id,
				}),
			).toBe(false);
			expect(yield* readRuntimeFx()).toBe(before);
		}).pipe(
			useGameFx({
				config: createJobTestConfig(),
			}),
		),
	);
});
