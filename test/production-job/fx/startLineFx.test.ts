import { Effect } from "effect";
import { describe, expect, it } from "vitest";
import { useGameFx } from "~test/support/useGameFx";
import { spawnItemFx } from "~test/support/spawnItemFx";
import { createJobTestConfig, prepareJobLineFx } from "~test/production-job/support/jobTestConfig";
import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { startLineFx } from "~/production-job/fx/startLineFx";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import { CommittedTransitionsFx } from "~/game-runtime/context/CommittedTransitionsFx";
import { advanceRuntimeElapsedFx } from "~/game-tick/fx/advanceRuntimeElapsedFx";

const props = {
	ownerItemId: "runtime:forge",
	productionUid: "line:forge:run",
};
const boardFn = (x: number, y = 0) => ({
	space: readSpaceInstanceIdFn({
		spaceUid: "home",
	}),
	position: {
		x,
		y,
	},
});

describe("startLineFx", () => {
	it("atomically pays a complete recipe and publishes one already-running Job", () => {
		Effect.runSync(
			Effect.gen(function* () {
				yield* prepareJobLineFx();
				const before = yield* readRuntimeFx();
				const job = yield* startLineFx(props);
				const runtime = yield* readRuntimeFx();
				expect(runtime.jobs).toEqual([
					job,
				]);
				expect(job.remainingMs).toBe(1000);
				expect(runtime.items.filter(({ item }) => item.uid === "water")).toHaveLength(
					before.items.filter(({ item }) => item.uid === "water").length - 3,
				);
				expect((yield* (yield* CommittedTransitionsFx).read).events).toContainEqual({
					type: "job:started",
					space: boardFn(0).space,
					jobId: job.id,
					itemUid: "forge",
					...props,
				});
			}).pipe(
				useGameFx({
					config: createJobTestConfig(),
				}),
			),
		);
	});
	it("rejects incomplete material without retaining intent or starting when later stock arrives", () => {
		Effect.runSync(
			Effect.gen(function* () {
				yield* spawnItemFx({
					id: props.ownerItemId,
					itemUid: "forge",
					location: boardFn(0),
				});
				yield* spawnItemFx({
					id: "tool",
					itemUid: "tool",
					location: boardFn(1, 1),
				});
				const before = yield* readRuntimeFx();
				expect(yield* startLineFx(props).pipe(Effect.result)).toMatchObject({
					_tag: "Failure",
					failure: {
						_tag: "LineRunUnavailableError",
					},
				});
				expect(yield* readRuntimeFx()).toBe(before);
				for (let index = 0; index < 3; index++)
					yield* spawnItemFx({
						id: `water:${index}`,
						itemUid: "water",
						location: boardFn(index + 1),
					});
				yield* advanceRuntimeElapsedFx({
					elapsedMs: 100,
				});
				expect((yield* readRuntimeFx()).jobs).toEqual([]);
				const job = yield* startLineFx(props);
				expect(job.remainingMs).toBe(1000);
				expect(
					(yield* readRuntimeFx()).items.some(({ item }) => item.uid === "water"),
				).toBe(false);
			}).pipe(
				useGameFx({
					config: createJobTestConfig(),
				}),
			),
		);
	});
	it("rejects a second start on a busy owner without spending more inputs", () => {
		Effect.runSync(
			Effect.gen(function* () {
				yield* prepareJobLineFx();
				const job = yield* startLineFx(props);
				const before = yield* readRuntimeFx();
				expect(yield* startLineFx(props).pipe(Effect.result)).toMatchObject({
					_tag: "Failure",
					failure: {
						_tag: "JobOwnerBusyError",
						ownerItemId: props.ownerItemId,
						jobIds: [
							job.id,
						],
					},
				});
				expect(yield* readRuntimeFx()).toBe(before);
			}).pipe(
				useGameFx({
					config: createJobTestConfig(),
				}),
			),
		);
	});
});
