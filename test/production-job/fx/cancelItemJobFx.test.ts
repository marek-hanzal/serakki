import { timeConditions } from "~test/condition/support/timeConditions";
import { readItemLineUseUidFn } from "~/item-definition/fn/readItemLineUseUidFn";

import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { Effect, Exit } from "effect";
import { expect, it } from "vitest";

import { cancelItemJobFx } from "~/production-job/fx/cancelItemJobFx";
import { enqueueLineFx } from "~/production-job/fx/enqueueLineFx";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import { CommittedTransitionsFx } from "~/game-runtime/context/CommittedTransitionsFx";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import type { StateSchema } from "~/game-persistence/schema/StateSchema";
import { useGameFx } from "~test/support/useGameFx";
import { advanceRuntimeElapsedFx } from "~/game-tick/fx/advanceRuntimeElapsedFx";
import { createJobTestConfig, prepareJobLineFx } from "~test/production-job/support/jobTestConfig";
import {
	clearItemJobQueueConfig,
	clearItemJobQueueState,
} from "~test/production-job/fx/clearItemJobQueueFx.test/fixture";

it("cancels exact active work without refunding consumed material or cancelling pending intent", () => {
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
					lines: base.items.forge.production!.lines.map((production) => ({
						...production,
						...production,
						input: [
							...production.input,
							{
								type: "counter",
								target: {
									type: "self",
								},
								counterUid: "energy",
								cost: 1,
							},
						],
						uid: production.uid,
					})),
				},
			},
		},
	});
	Effect.runSync(
		Effect.gen(function* () {
			const owner = yield* prepareJobLineFx();
			yield* enqueueLineFx({
				ownerItemId: owner.id,
				executionUid: readItemLineUseUidFn({
					type: "production",
					uid: "line:forge:run",
				}),
			});
			yield* advanceRuntimeElapsedFx({
				elapsedMs: 100,
			});
			yield* enqueueLineFx({
				ownerItemId: owner.id,
				executionUid: readItemLineUseUidFn({
					type: "production",
					uid: "line:forge:run",
				}),
			});
			const before = yield* readRuntimeFx();
			expect(before.items.find((item) => item.id === owner.id)?.counters?.energy.value).toBe(
				1,
			);
			const job = before.jobs[0];
			expect(job).toBeDefined();
			expect(before.items.filter((item) => item.item.uid === "water")).toHaveLength(3);
			const reserved = before.items.find((item) => item.location.scope === "reserved")!;
			const cancelled = yield* cancelItemJobFx({
				ownerItemId: owner.id,
				jobId: job.id,
			});
			expect(cancelled).toBe(true);
			const after = yield* readRuntimeFx();
			expect(after.items.find((item) => item.id === owner.id)?.counters?.energy.value).toBe(
				1,
			);
			expect(after.jobs).toHaveLength(0);
			expect(after.jobQueue).toEqual(before.jobQueue);
			expect(after.items.filter((item) => item.item.uid === "water").length).toBe(3);
			expect(after.items.filter((item) => item.item.uid === "tool").length).toBe(2);
			expect(after.items.some((item) => item.location.scope === "reserved")).toBe(false);
			expect(after.items.find((item) => item.id === reserved.id)).toMatchObject({
				item: reserved.item,
				location: {
					scope: "board",
				},
			});
			const transition = yield* (yield* CommittedTransitionsFx).read;
			expect(transition.events).toContainEqual({
				type: "job:aborted",
				space: readSpaceInstanceIdFn({
					spaceUid: "home",
				}),
				itemUid: owner.item.uid,
				jobId: job.id,
				ownerItemId: owner.id,
				executionUid: job.executionUid,
				reason: "player-cancelled",
			});
			expect(transition.events.some((event) => event.type === "job:completed")).toBe(false);
			expect(
				transition.events.some(
					(event) =>
						event.type === "item:consumed" ||
						(event.type === "item:removed" && event.snapshot.item.uid === "water"),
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
			const stale = yield* cancelItemJobFx({
				ownerItemId: "runtime:forge:primary",
				jobId: "already-completed",
			});
			const foreign = yield* cancelItemJobFx({
				ownerItemId: "runtime:forge:other",
				jobId: "job:active",
			});
			expect(stale).toBe(false);
			expect(foreign).toBe(false);
			expect(yield* readRuntimeFx()).toEqual(before);
		}).pipe(
			useGameFx({
				config: clearItemJobQueueConfig,
				state: clearItemJobQueueState,
			}),
		),
	);
});

it("preserves active work and its materials when a reservation cannot be returned", () => {
	const config = GameConfigSchema.parse({
		...clearItemJobQueueConfig,
		spaces: clearItemJobQueueConfig.spaces.map((space) => ({
			...space,
			width: 1,
			height: 1,
		})),
		meta: {
			...clearItemJobQueueConfig.meta,
			defaultSpaceSize: {
				width: 1,
				height: 1,
			},
		},
		items: {
			...clearItemJobQueueConfig.items,
			tool: {
				...timeConditions,
				...clearItemJobQueueConfig.items.tool,
			},
		},
	});
	const state: StateSchema.Type = {
		...clearItemJobQueueState,
		items: [
			clearItemJobQueueState.items[0],
			{
				id: "reserved",
				itemUid: "tool",

				location: {
					scope: "reserved",
					jobId: "job:active",
					inputIndex: 1,
				},
			},
		],
		jobQueue: clearItemJobQueueState.jobQueue.filter(
			(request) => request.ownerItemId === "runtime:forge:primary",
		),
	};
	Effect.runSync(
		Effect.gen(function* () {
			const before = yield* readRuntimeFx();
			const result = yield* Effect.exit(
				cancelItemJobFx({
					ownerItemId: "runtime:forge:primary",
					jobId: "job:active",
				}),
			);
			expect(Exit.isFailure(result)).toBe(true);
			expect(yield* readRuntimeFx()).toEqual(before);
		}).pipe(
			useGameFx({
				config,
				state,
			}),
		),
	);
});
