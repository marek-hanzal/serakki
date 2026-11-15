import { Effect } from "effect";
import { expect, it } from "vitest";
import { validateGameConfigFx } from "~/game-config-validation/fx/validateGameConfigFx";
import { decodeSerakkiSaveFx } from "~/game-persistence/fx/decodeSerakkiSaveFx";
import { encodeSerakkiSaveFn } from "~/game-persistence/fn/encodeSerakkiSaveFn";
import { fromRuntimeFn } from "~/game-persistence/fn/fromRuntimeFn";
import { fromStateFx } from "~/game-persistence/fx/fromStateFx";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import { startFx } from "~/game-start/fx/startFx";
import { advanceRuntimeElapsedFx } from "~/game-tick/fx/advanceRuntimeElapsedFx";
import { RuntimeStoreFx } from "~/game-runtime/context/RuntimeStoreFx";
import type { CheckpointSchema } from "~/game-persistence/schema/CheckpointSchema";
import { JobTestUids as U } from "~test/production-job/support/jobTestConfig";
import { startActionLineFx } from "~/production-job/fx/startActionLineFx";
import { selectionFn, spaceIdFn, settleFx } from "~test/outcome/fx/AtmosphereOutcome.test/fixture";
import { startLineFx } from "~test/production-job/support/startLineTestFx";
import { spawnItemFx } from "~test/support/spawnItemFx";
import { useGameFx } from "~test/support/useGameFx";
import {
	createTimeOutcomeConfigFn,
	TimeOutcomeUids as T,
	type TimeOutcomePath,
} from "./timeOutcome.test/fixture";

// Losing an in-step assignment breaks authored gameplay; save/replay must preserve this ordering.
it.each<TimeOutcomePath>([
	"job",
	"interval",
])(
	"retains a %s Time assignment with pinned gates, later observations and deterministic replay",
	(path) => {
		const config = createTimeOutcomeConfigFn(path);
		const replayFx = (checkpoint: CheckpointSchema.Type, elapsedMs: number) =>
			Effect.gen(function* () {
				yield* advanceRuntimeElapsedFx({
					elapsedMs,
				});
				return {
					runtime: yield* readRuntimeFx(),
					checkpoint: yield* (yield* RuntimeStoreFx).readCheckpoint,
				};
			}).pipe(
				useGameFx({
					config,
					checkpoint,
				}),
			);
		Effect.runSync(
			Effect.gen(function* () {
				const diagnostics = yield* validateGameConfigFx({
					config,
					provenance: {
						items: {},
					},
				});
				expect(diagnostics.filter(({ severity }) => severity === "error")).toEqual([]);
				yield* startFx();
				const forge = yield* spawnItemFx({
					itemUid: U.forge,
					spaceUid: U.home,
					position: {
						x: 0,
						y: 0,
					},
				});
				const water = yield* spawnItemFx({
					itemUid: U.water,
					spaceUid: U.home,
					position: {
						x: 1,
						y: 0,
					},
				});
				const tool = yield* spawnItemFx({
					itemUid: U.tool,
					spaceUid: U.home,
					position: {
						x: 2,
						y: 0,
					},
				});
				yield* startLineFx({
					ownerItemId: tool.id,
					productionUid: T.work,
				});
				if (path === "job")
					yield* startActionLineFx({
						ownerItemId: forge.id,
					});
				const remote = spaceIdFn(yield* readRuntimeFx(), U.remote);
				yield* settleFx(
					[
						selectionFn(T.storm, 1),
					],
					remote,
				);
				const seed = yield* (yield* RuntimeStoreFx).readCheckpoint;
				const first = yield* replayFx(seed, 100);
				expect(first.runtime.time).toBe(720.0375);
				if (path === "job") {
					const sameStart = {
						...first.checkpoint,
						state: {
							...first.checkpoint.state,
							time: seed.state.time,
						},
					};
					const reassigned = yield* replayFx(sameStart, 100);
					expect(reassigned.runtime.time).toBe(sameStart.state.time);
				}
				const assigned = yield* replayFx(first.checkpoint, 100);
				expect(assigned.runtime.time).toBe(720);
				expect(assigned.runtime.cheats).toEqual({
					everEnabled: false,
					speedUpGameplay: false,
				});
				expect(
					assigned.runtime.items.find(({ id }) => id === water.id)?.counters?.[T.seen],
				).toEqual({
					min: 0,
					max: 10,
					value: 1,
				});
				expect(
					assigned.runtime.jobs.find(({ ownerItemId }) => ownerItemId === tool.id)
						?.remainingMs,
				).toBe(9800);
				expect(
					assigned.runtime.items.find(({ id }) => id === tool.id)?.schedule,
				).toMatchObject({
					[T.phase]: {
						remainingMs: 9800,
					},
					[T.interval]: {
						remainingMs: 9800,
					},
				});
				expect(assigned.runtime.atmosphereBySpace?.[remote]?.transition?.elapsed).toBe(
					0.075,
				);

				const state = fromRuntimeFn({
					runtime: assigned.runtime,
				});
				const decoded = yield* decodeSerakkiSaveFx(
					encodeSerakkiSaveFn({
						version: "1.0",
						checkpoint: assigned.checkpoint,
					}),
				);
				const hydrated = yield* fromStateFx({
					state: decoded.checkpoint.state,
				});
				expect(
					fromRuntimeFn({
						runtime: hydrated,
					}),
				).toEqual(state);
				const resumed = yield* replayFx(decoded.checkpoint, 100);
				const next = yield* replayFx(assigned.checkpoint, 100);
				const grouped = yield* replayFx(seed, 300);
				expect(resumed.checkpoint).toEqual(next.checkpoint);
				expect(grouped.checkpoint.random).toEqual(next.checkpoint.random);
				expect(grouped.checkpoint.identityCursor).toBe(next.checkpoint.identityCursor);
				// Split replay commits three outer writes; grouped replay commits one.
				expect(next.checkpoint.sequence).toBe(grouped.checkpoint.sequence + 2);
				expect(next.runtime.time).toBe(720.0375);
				expect(
					next.runtime.items.find(({ id }) => id === water.id)?.counters?.[T.seen],
				).toEqual({
					min: 0,
					max: 10,
					value: 1,
				});
				expect(
					fromRuntimeFn({
						runtime: resumed.runtime,
					}),
				).toEqual(
					fromRuntimeFn({
						runtime: next.runtime,
					}),
				);
				expect(
					fromRuntimeFn({
						runtime: grouped.runtime,
					}),
				).toEqual(
					fromRuntimeFn({
						runtime: next.runtime,
					}),
				);
			}).pipe(
				useGameFx({
					config,
				}),
			),
		);
	},
);
