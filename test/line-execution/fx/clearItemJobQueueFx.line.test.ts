import { readLineExecutionUidFn } from "~/line-execution/fn/readLineExecutionUidFn";
import { constantConditions } from "~test/condition/support/constantConditions";
import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { Effect, Result } from "effect";
import { expect, it } from "vitest";

import { useGameFx } from "~test/support/useGameFx";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import type { StateSchema } from "~/game-persistence/schema/StateSchema";
import { CommittedTransitionsFx } from "~/game-runtime/context/CommittedTransitionsFx";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import { clearItemJobQueueFx } from "~/line-execution/fx/clearItemJobQueueFx";
import {
	clearItemJobQueueConfig,
	clearItemJobQueueState,
} from "./clearItemJobQueueFx.test/fixture";

const ownerItemId = "runtime:forge:primary";
const lineUid = "line:forge:run";
const otherLineUid = "line:forge:other";
const production = clearItemJobQueueConfig.items.forge.production;
const firstProduction = production?.lines[0];
if (production === undefined || firstProduction === undefined)
	throw new Error("Expected Production fixture.");
const config = GameConfigSchema.parse({
	...clearItemJobQueueConfig,
	items: {
		...clearItemJobQueueConfig.items,
		forge: {
			...clearItemJobQueueConfig.items.forge,
			production: {
				...production,
				maxQueueSize: 4,
				lines: [
					...production.lines,
					{
						...firstProduction,
						uid: otherLineUid,
						lineUid: otherLineUid,
					},
					{
						...firstProduction,
						uid: "line:active",
						lineUid: "line:active",
					},
				],
			},
			lines: [
				...clearItemJobQueueConfig.items.forge!.lines,
				{
					...clearItemJobQueueConfig.items.forge!.lines[0],
					uid: otherLineUid,
				},
				{
					...clearItemJobQueueConfig.items.forge!.lines[0],
					uid: "line:active",
				},
			],
		},
	},
});
const state: StateSchema.Type = {
	...clearItemJobQueueState,
	jobs: clearItemJobQueueState.jobs.map((job) => ({
		...job,
		lineUid: "line:active",
		executionUid: readLineExecutionUidFn({
			type: "production",
			uid: "line:active",
		}),
	})),
	jobQueue: [
		...clearItemJobQueueState.jobQueue,
		{
			id: "queued:other-line",
			ownerItemId,
			executionUid: readLineExecutionUidFn({
				type: "production",
				uid: otherLineUid,
			}),
		},
	],
	items: [
		...clearItemJobQueueState.items,
		{
			id: "active:material",
			itemUid: "water",

			location: {
				scope: "job",
				jobId: "job:active",
				inputIndex: 0,
			},
		},
		{
			id: "buffer:selected",
			itemUid: "tool",

			location: {
				scope: "input",
				ownerItemId,
				executionUid: readLineExecutionUidFn({
					type: "production",
					uid: lineUid,
				}),
				inputIndex: 1,
			},
		},
		{
			id: "buffer:other-line",
			itemUid: "tool",

			location: {
				scope: "input",
				ownerItemId,
				executionUid: readLineExecutionUidFn({
					type: "production",
					uid: otherLineUid,
				}),
				inputIndex: 1,
			},
		},
	],
};

it("clears one owner's selected line atomically while retaining other lines, owners and active material", () => {
	const result = Effect.runSync(
		Effect.gen(function* () {
			const before = yield* readRuntimeFx();
			const previousSequence = (yield* (yield* CommittedTransitionsFx).read).sequence;
			const cleared = yield* clearItemJobQueueFx({
				ownerItemId,
				executionUid: readLineExecutionUidFn({
					type: "production",
					uid: lineUid,
				}),
			});
			const after = yield* readRuntimeFx();
			const transition = yield* (yield* CommittedTransitionsFx).read;
			// A stale click and a request belonging to another line are exact no-ops.
			yield* clearItemJobQueueFx({
				ownerItemId,
				executionUid: readLineExecutionUidFn({
					type: "production",
					uid: lineUid,
				}),
				requestId: "job:queued:first",
			});
			yield* clearItemJobQueueFx({
				ownerItemId,
				executionUid: readLineExecutionUidFn({
					type: "production",
					uid: lineUid,
				}),
				requestId: "queued:other-line",
			});
			return {
				before,
				after,
				cleared,
				transition,
				previousSequence,
				repeated: yield* readRuntimeFx(),
			};
		}).pipe(
			useGameFx({
				config,
				state,
			}),
		),
	);
	expect(result.cleared.map((request) => request.id)).toEqual([
		"job:queued:first",
		"job:queued:second",
	]);
	expect(result.after.jobQueue).toEqual(
		result.before.jobQueue.filter(
			(request) =>
				request.ownerItemId !== ownerItemId ||
				request.executionUid !==
					readLineExecutionUidFn({
						type: "production",
						uid: lineUid,
					}),
		),
	);
	expect(result.after.jobs).toEqual(result.before.jobs);
	for (const id of [
		"active:material",
		"buffer:other-line",
	]) {
		expect(result.after.items.find((item) => item.id === id)).toEqual(
			result.before.items.find((item) => item.id === id),
		);
	}
	expect(
		result.after.items
			.filter((item) => item.item.uid === "tool" && item.location.scope === "board")
			.map((item) => item.id),
	).toHaveLength(1);
	expect(result.transition.sequence).toBe(result.previousSequence + 1);
	expect(result.transition.events).toContainEqual({
		type: "job-queue:cleared",
		space: readSpaceInstanceIdFn({
			spaceUid: "home",
		}),
		ownerItemId,
		itemUid: "forge",
		clearedRequestCount: 2,
	});
	expect(result.repeated).toBe(result.after);
});

it("rolls back the selected line clear when its buffered material cannot return", () => {
	const blockedConfig = GameConfigSchema.parse({
		...constantConditions,
		...config,
		spaces: config.spaces.map((space) => ({
			...space,
			width: 2,
			height: 1,
		})),
		meta: {
			...config.meta,
			board: {
				width: 2,
				height: 1,
			},
		},
		items: {
			...config.items,
			tool: {
				...config.items.tool,
			},
		},
	});
	const result = Effect.runSync(
		Effect.gen(function* () {
			const before = yield* readRuntimeFx();
			const transition = yield* (yield* CommittedTransitionsFx).read;
			const attempt = yield* Effect.result(
				clearItemJobQueueFx({
					ownerItemId,
					executionUid: readLineExecutionUidFn({
						type: "production",
						uid: lineUid,
					}),
				}),
			);
			return {
				before,
				attempt,
				after: yield* readRuntimeFx(),
				transition,
				afterTransition: yield* (yield* CommittedTransitionsFx).read,
			};
		}).pipe(
			useGameFx({
				config: blockedConfig,
				state,
			}),
		),
	);
	expect(result.attempt).toEqual(
		Result.fail(
			expect.objectContaining({
				_tag: "PlacementUnavailableError",
			}),
		),
	);
	expect(result.after).toBe(result.before);
	expect(result.afterTransition).toBe(result.transition);
});
