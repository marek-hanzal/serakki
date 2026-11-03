import { Effect } from "effect";
import { expect, it } from "vitest";
import { transitionAtmosphereFx } from "~/atmosphere/fx/transitionAtmosphereFx";
import { validateGameConfigFx } from "~/game-config-validation/fx/validateGameConfigFx";
import { decodeSerakkiSaveFx } from "~/game-persistence/fx/decodeSerakkiSaveFx";
import { encodeSerakkiSaveFn } from "~/game-persistence/fn/encodeSerakkiSaveFn";
import { fromRuntimeFn } from "~/game-persistence/fn/fromRuntimeFn";
import { fromStateFx } from "~/game-persistence/fx/fromStateFx";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import { startFx } from "~/game-start/fx/startFx";
import { replayRuntimeStepsFx } from "~/game-tick/fx/replayRuntimeStepsFx";
import { readItemLineUseUidFn } from "~/item-definition/fn/readItemLineUseUidFn";
import { enqueueDefaultLineFx } from "~/production-job/fx/enqueueDefaultLineFx";
import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { startLineFx } from "~test/production-job/support/startLineTestFx";
import { spawnItemFx } from "~test/support/spawnItemFx";
import { useGameFx } from "~test/support/useGameFx";
import { createTimeOutcomeConfigFn, type TimeOutcomePath } from "./timeOutcome.test/fixture";

// Losing an in-step assignment breaks authored gameplay; save/replay must preserve this ordering.
it.each<TimeOutcomePath>([
	"job",
	"interval",
	"lifetime",
	"reaction",
])(
	"retains a %s Time assignment with pinned gates, later observations and deterministic replay",
	(path) => {
		const config = createTimeOutcomeConfigFn(path);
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
				for (const [index, itemUid] of [
					"forge",
					"water",
					"tool",
				].entries()) {
					yield* spawnItemFx({
						id: itemUid,
						itemUid,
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
				}
				yield* startLineFx({
					ownerItemId: "tool",
					executionUid: readItemLineUseUidFn({
						type: "production",
						uid: "work",
					}),
				});
				if (path === "job")
					yield* enqueueDefaultLineFx({
						ownerItemId: "forge",
					});
				const remote = readSpaceInstanceIdFn({
					spaceUid: "remote",
				});
				yield* transitionAtmosphereFx({
					space: remote,
					atmosphereUid: "storm",
					duration: 1,
					sweep: {
						angle: 0,
						softness: 0.3,
						irregularity: 0,
					},
				});
				const seed = yield* readRuntimeFx();
				const first = yield* replayRuntimeStepsFx({
					runtime: seed,
					elapsedMs: 100,
				});
				expect(first.runtime.time).toBe(720.0375);
				if (path === "job") {
					const sameStart = {
						...first.runtime,
						time: seed.time,
					};
					const reassigned = yield* replayRuntimeStepsFx({
						runtime: sameStart,
						elapsedMs: 100,
					});
					expect(reassigned.runtime.time).toBe(sameStart.time);
				}
				const assigned = yield* replayRuntimeStepsFx({
					runtime: first.runtime,
					elapsedMs: 100,
				});
				expect(assigned.runtime.time).toBe(720);
				expect(assigned.runtime.cheats).toEqual({
					enabled: false,
					everEnabled: false,
					speedUpGameplay: false,
				});
				expect(
					assigned.runtime.items.find(({ id }) => id === "water")?.counters?.seen,
				).toEqual({
					value: 1,
					min: 0,
					max: 5,
				});
				expect(
					assigned.runtime.jobs.find(({ ownerItemId }) => ownerItemId === "tool")
						?.remainingMs,
				).toBe(9800);
				expect(
					assigned.runtime.items.find(({ id }) => id === "tool")?.schedule,
				).toMatchObject({
					remainingDurationMs: 9800,
					remainingIntervalMs: 9800,
				});
				expect(assigned.runtime.atmosphereBySpace?.[remote]?.transition?.elapsed).toBe(0);

				const state = fromRuntimeFn({
					runtime: assigned.runtime,
				});
				const decoded = yield* decodeSerakkiSaveFx(
					encodeSerakkiSaveFn({
						version: "1.0",
						state,
					}),
				);
				const hydrated = yield* fromStateFx({
					state: decoded.state,
				});
				expect(
					fromRuntimeFn({
						runtime: hydrated,
					}),
				).toEqual(state);
				const resumed = yield* replayRuntimeStepsFx({
					runtime: hydrated,
					elapsedMs: 100,
				});
				const next = yield* replayRuntimeStepsFx({
					runtime: assigned.runtime,
					elapsedMs: 100,
				});
				const grouped = yield* replayRuntimeStepsFx({
					runtime: seed,
					elapsedMs: 300,
				});
				expect(next.runtime.time).toBe(720.0375);
				expect(next.runtime.items.find(({ id }) => id === "water")?.counters?.seen).toEqual(
					{
						value: 1,
						min: 0,
						max: 10,
					},
				);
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
