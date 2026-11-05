import { timeConditions } from "~test/condition/support/timeConditions";
import { readItemLineUseUidFn } from "~/item-definition/fn/readItemLineUseUidFn";
import { Effect } from "effect";
import { describe, expect, it } from "vitest";

import { useGameFx } from "~test/support/useGameFx";
import { CommittedTransitionsFx } from "~/game-runtime/context/CommittedTransitionsFx";
import { autofillLineInputFx } from "~/production-input/fx/autofillLineInputFx";
import { withdrawLineInputFx } from "~/production-input/fx/withdrawLineInputFx";
import { enqueueLineFx } from "~/production-job/fx/enqueueLineFx";
import { readItemDetailQueueFx } from "~/item-detail-read/fx/readItemDetailQueueFx";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import { advanceRuntimeElapsedFx } from "~/game-tick/fx/advanceRuntimeElapsedFx";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { spawnItemFx } from "~test/support/spawnItemFx";
import {
	sourceLocation,
	workshopLocation,
} from "~test/production-input/support/inputRuntimeTestConfig";
import {
	lineUid,
	ownerItemId,
	prepareQueuedBufferedLineFx,
	queuedInputTestConfig,
} from "~test/production-input/fx/withdrawLineInputFx.queue.test/prepareQueuedBufferedLineFx";

const otherLineUid = "line:workshop:other";
const config = GameConfigSchema.parse({
	...queuedInputTestConfig,
	items: {
		...queuedInputTestConfig.items,
		workshop: {
			...timeConditions,
			...queuedInputTestConfig.items.workshop,
			production: {
				...queuedInputTestConfig.items.workshop.production,
				lines: [
					...queuedInputTestConfig.items.workshop.production!.lines,
					{
						...queuedInputTestConfig.items.workshop.production!.lines[0],
						uid: otherLineUid,
						line: {
							...queuedInputTestConfig.items.workshop.production!.lines[0].line,
							uid: otherLineUid,
						},
					},
				],
			},
			lines: [
				...queuedInputTestConfig.items.workshop.lines,
			],
		},
	},
});

describe("line input withdrawal queue contract", () => {
	it("withdraws one input and cancels only its line queue before autofill can replace it", () => {
		const result = Effect.runSync(
			Effect.gen(function* () {
				const requests = yield* prepareQueuedBufferedLineFx();
				const otherLineRequest = yield* enqueueLineFx({
					ownerItemId,
					executionUid: readItemLineUseUidFn({
						type: "production",
						uid: otherLineUid,
					}),
				});
				const before = yield* readRuntimeFx();
				const withdrawal = yield* withdrawLineInputFx({
					inputIndex: 0,
					executionUid: readItemLineUseUidFn({
						type: "production",
						uid: lineUid,
					}),
					ownerItemId,
					amount: "one",
				});
				const after = yield* readRuntimeFx();
				yield* advanceRuntimeElapsedFx({
					elapsedMs: 100,
				});
				return {
					after,
					before,
					...requests,
					otherLineRequest,
					settled: yield* readRuntimeFx(),
					withdrawal,
					queue: yield* readItemDetailQueueFx({
						itemId: ownerItemId,
						runtime: after,
					}),
				};
			}).pipe(
				useGameFx({
					config,
				}),
			),
		);

		expect(result.withdrawal.withdrawnItemCount).toBe(1);
		expect(result.after.jobQueue).toEqual(
			result.before.jobQueue.filter(
				(request) =>
					request.ownerItemId !== ownerItemId ||
					request.executionUid !==
						readItemLineUseUidFn({
							type: "production",
							uid: lineUid,
						}),
			),
		);
		expect(result.after.jobQueue.map(({ id }) => id)).toEqual([
			result.globalRequestIds[1],
			result.otherLineRequest.id,
		]);
		expect(result.queue).toMatchObject({
			active: [],
			kind: "available",
			request: [
				{
					requestId: result.otherLineRequest.id,
				},
			],
		});
		expect(
			result.after.items.filter(
				(item) =>
					item.location.scope === "input" && item.location.ownerItemId === ownerItemId,
			),
		).toHaveLength(2);
		expect(
			result.settled.jobs.filter(
				(job) =>
					job.executionUid ===
					readItemLineUseUidFn({
						type: "production",
						uid: lineUid,
					}),
			),
		).toEqual([]);
		expect(
			result.settled.items.filter(
				(item) =>
					item.location.scope === "input" && item.location.ownerItemId === ownerItemId,
			),
		).toHaveLength(2);
	});

	it.each([
		"queue",
		"targeted",
	])("returns exact Autofill identities after withdrawal from %s admission", (admission) => {
		const result = Effect.runSync(
			Effect.gen(function* () {
				const target = {
					ownerItemId,
					executionUid: readItemLineUseUidFn({
						type: "production",
						uid: lineUid,
					}),
					inputIndex: 0,
				};
				yield* spawnItemFx({
					id: ownerItemId,
					itemUid: "workshop",
					location: workshopLocation,
				});
				yield* spawnItemFx({
					id: "runtime:buffered-water",
					itemUid: "water",
					location: sourceLocation(1),
				});
				expect(yield* autofillLineInputFx(target)).toBe(1);
				yield* advanceRuntimeElapsedFx({
					elapsedMs: 1_000,
				});
				for (let index = 2; index <= 3; index++) {
					yield* spawnItemFx({
						id: `runtime:source-water:${index}`,
						itemUid: "water",
						location: sourceLocation(index),
					});
				}
				if (admission === "queue") {
					yield* enqueueLineFx(target);
					yield* advanceRuntimeElapsedFx({
						elapsedMs: 100,
					});
				} else expect(yield* autofillLineInputFx(target)).toBe(2);
				const outbound = yield* readRuntimeFx();
				yield* withdrawLineInputFx({
					...target,
					amount: "one",
				});
				const after = yield* readRuntimeFx();
				const withdrawal = yield* (yield* CommittedTransitionsFx).read;
				yield* advanceRuntimeElapsedFx({
					elapsedMs: 1_000,
				});
				return {
					outbound,
					after,
					withdrawal,
					settled: yield* readRuntimeFx(),
				};
			}).pipe(
				useGameFx({
					config: queuedInputTestConfig,
				}),
			),
		);

		expect(result.outbound.jobQueue).toHaveLength(admission === "queue" ? 1 : 0);
		expect(
			result.outbound.items.filter(
				(item) => item.location.scope === "delivery" && item.location.phase === "outbound",
			),
		).toHaveLength(2);
		expect(result.after.jobQueue).toEqual([]);
		expect(
			result.after.items.filter(
				(item) => item.location.scope === "delivery" && item.location.phase === "outbound",
			),
		).toHaveLength(0);
		expect(
			result.after.items.filter(
				(item) => item.location.scope === "delivery" && item.location.phase === "returning",
			),
		).toHaveLength(2);
		expect(result.withdrawal.events.filter(({ type }) => type === "job-queue:cleared")).toEqual(
			admission === "queue"
				? [
						expect.objectContaining({
							ownerItemId,
							clearedRequestCount: 1,
						}),
					]
				: [],
		);
		for (const index of [
			2,
			3,
		])
			expect(
				result.settled.items.find(({ id }) => id === `runtime:source-water:${index}`)
					?.location,
			).toEqual(sourceLocation(index));
		expect(
			result.settled.items.filter(({ location }) => location.scope === "input"),
		).toHaveLength(0);
		expect(result.settled.jobs).toHaveLength(0);
	});
});
