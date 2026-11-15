import { Effect } from "effect";
import { describe, expect, it } from "vitest";
import { useGameFx } from "~test/support/useGameFx";
import { spawnItemFx } from "~test/support/spawnItemFx";
import {
	createJobTestConfig,
	prepareJobLineFx,
	JobTestUids as U,
} from "~test/production-job/support/jobTestConfig";
import { startLineFx } from "~/production-job/fx/startLineFx";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import { CommittedTransitionsFx } from "~/game-runtime/context/CommittedTransitionsFx";
import { advanceRuntimeElapsedFx } from "~/game-tick/fx/advanceRuntimeElapsedFx";

describe("startLineFx", () => {
	it("atomically pays a complete recipe and publishes one already-running Job", () => {
		Effect.runSync(
			Effect.gen(function* () {
				const owner = yield* prepareJobLineFx();
				const props = {
					ownerItemId: owner.id,
					productionUid: U.line,
				};
				const before = yield* readRuntimeFx();
				const job = yield* startLineFx(props);
				const runtime = yield* readRuntimeFx();
				expect(runtime.jobs).toEqual([
					job,
				]);
				expect(job.remainingMs).toBe(1000);
				expect(runtime.items.filter(({ item }) => item.uid === U.water)).toHaveLength(
					before.items.filter(({ item }) => item.uid === U.water).length - 3,
				);
				expect((yield* (yield* CommittedTransitionsFx).read).events).toContainEqual({
					type: "job:started",
					space: owner.location.space,
					jobId: job.id,
					itemUid: U.forge,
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
				const owner = yield* spawnItemFx({
					itemUid: U.forge,
					spaceUid: U.home,
					position: {
						x: 0,
						y: 0,
					},
				});
				const props = {
					ownerItemId: owner.id,
					productionUid: U.line,
				};
				yield* spawnItemFx({
					itemUid: U.tool,
					spaceUid: U.home,
					position: {
						x: 1,
						y: 1,
					},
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
						itemUid: U.water,
						spaceUid: U.home,
						position: {
							x: index + 1,
							y: 0,
						},
					});
				yield* advanceRuntimeElapsedFx({
					elapsedMs: 100,
				});
				expect((yield* readRuntimeFx()).jobs).toEqual([]);
				const job = yield* startLineFx(props);
				expect(job.remainingMs).toBe(1000);
				expect(
					(yield* readRuntimeFx()).items.some(({ item }) => item.uid === U.water),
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
				const owner = yield* prepareJobLineFx();
				const props = {
					ownerItemId: owner.id,
					productionUid: U.line,
				};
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
