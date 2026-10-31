import { readLineExecutionUidFn } from "~/line-execution/fn/readLineExecutionUidFn";
import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { Effect } from "effect";
import { describe, expect, it } from "vitest";

import { useGameFx } from "~test/support/useGameFx";
import { attemptQueuedLineStartFx } from "~/line-execution/fx/attemptQueuedLineStartFx";
import type { JobQueueRequestSchema } from "~/line-execution/schema/JobQueueRequestSchema";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import type { RuntimeItemSchema } from "~/game-runtime/schema/RuntimeItemSchema";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import { createJobTestConfig, prepareJobLineFx } from "~test/line-execution/support/jobTestConfig";

const config = createJobTestConfig(2);
const request = {
	id: "job:request",
	ownerItemId: "runtime:forge",
	executionUid: readLineExecutionUidFn({
		type: "production",
		uid: "line:forge:run",
	}),
} satisfies JobQueueRequestSchema.Type;
const owner = {
	id: request.ownerItemId,
	item: config.items.forge,
	location: {
		scope: "board",
		space: readSpaceInstanceIdFn({
			spaceUid: "home",
		}),
		position: {
			x: 0,
			y: 0,
		},
	},

	revision: "revision:owner",
} satisfies RuntimeItemSchema.Type;

const runAttempt = (runtime: RuntimeSchema.Type, requestId = request.id) =>
	Effect.runSync(
		Effect.result(
			attemptQueuedLineStartFx({
				requestId,
				runtime,
			}),
		).pipe(
			useGameFx({
				config,
			}),
		),
	);

describe("attemptQueuedLineStartFx", () => {
	it("returns empty when the exact request is no longer queued", () => {
		const runtime = {
			cheats: {
				enabled: false,
				everEnabled: false,
				speedUpGameplay: false,
			},
			time: 720,
			currentSpace: readSpaceInstanceIdFn({
				spaceUid: "home",
			}),
			spaceUidByInstance: {
				[readSpaceInstanceIdFn({
					spaceUid: "home",
				})]: "home",
			},
			items: [
				owner,
			],
			jobs: [],
			jobQueue: [],

			defaultProductionByOwnerItemId: {},
		} satisfies RuntimeSchema.Type;

		const result = runAttempt(runtime);

		expect(result).toMatchObject({
			_tag: "Success",
			success: {
				type: "empty",
			},
		});
		if (result._tag === "Success") expect(result.success.runtime).toBe(runtime);
	});

	it("propagates a missing owner instead of retrying forever", () => {
		const runtime = {
			cheats: {
				enabled: false,
				everEnabled: false,
				speedUpGameplay: false,
			},
			time: 720,
			currentSpace: readSpaceInstanceIdFn({
				spaceUid: "home",
			}),
			spaceUidByInstance: {
				[readSpaceInstanceIdFn({
					spaceUid: "home",
				})]: "home",
			},
			items: [],
			jobs: [],
			jobQueue: [
				request,
			],

			defaultProductionByOwnerItemId: {},
		} satisfies RuntimeSchema.Type;

		expect(runAttempt(runtime)).toMatchObject({
			_tag: "Failure",
			failure: {
				_tag: "ItemNotFoundError",
			},
		});
	});

	it("propagates a missing line from a live request", () => {
		const missingLineRequest = {
			...request,
			executionUid: readLineExecutionUidFn({
				type: "production",
				uid: "line:missing",
			}),
		} satisfies JobQueueRequestSchema.Type;
		const runtime = {
			cheats: {
				enabled: false,
				everEnabled: false,
				speedUpGameplay: false,
			},
			time: 720,
			currentSpace: readSpaceInstanceIdFn({
				spaceUid: "home",
			}),
			spaceUidByInstance: {
				[readSpaceInstanceIdFn({
					spaceUid: "home",
				})]: "home",
			},
			items: [
				owner,
			],
			jobs: [],
			jobQueue: [
				missingLineRequest,
			],

			defaultProductionByOwnerItemId: {},
		} satisfies RuntimeSchema.Type;

		expect(runAttempt(runtime)).toMatchObject({
			_tag: "Failure",
			failure: {
				_tag: "LineExecutionNotFoundError",
			},
		});
	});

	it("starts the exact selected later request through the canonical pipeline", () => {
		const result = Effect.runSync(
			Effect.gen(function* () {
				yield* prepareJobLineFx();
				const prepared = yield* readRuntimeFx();
				const secondRequest = {
					...request,
					id: "job:request:second",
				} satisfies JobQueueRequestSchema.Type;
				const runtime = {
					...prepared,
					jobQueue: [
						request,
						secondRequest,
					],
				} satisfies RuntimeSchema.Type;
				return yield* attemptQueuedLineStartFx({
					requestId: secondRequest.id,
					runtime,
				});
			}).pipe(
				useGameFx({
					config,
				}),
			),
		);

		expect(result.type).toBe("started");
		if (result.type !== "started") throw new Error("Expected the selected request to start.");
		expect(result.job.executionUid).toBe(request.executionUid);
		expect(result.runtime.jobQueue).toEqual([
			expect.objectContaining({
				id: request.id,
			}),
		]);
	});
});
