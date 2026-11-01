import { Effect } from "effect";
import { expect, it } from "vitest";
import { transitionAtmosphereFx } from "~/atmosphere/fx/transitionAtmosphereFx";
import { CommittedTransitionsFx } from "~/game-runtime/context/CommittedTransitionsFx";
import { modifyRuntimeFx } from "~/game-runtime/fx/modifyRuntimeFx";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import { startFx } from "~/game-start/fx/startFx";
import { readTileLightingFx } from "~/lighting/fx/readTileLightingFx";
import { readItemLineUseUidFn } from "~/item-definition/fn/readItemLineUseUidFn";
import { attemptImmediateLineFx } from "~/production-line/fx/attemptImmediateLineFx";
import type { OutcomeSchema } from "~/outcome/schema/OutcomeSchema";
import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { resolveSpaceInstanceFx } from "~/space/fx/resolveSpaceInstanceFx";
import {
	constantLineConditions,
	constantOutcomeConditions,
} from "~test/condition/support/constantConditions";
import { startLineFx } from "~test/production-job/support/startLineTestFx";
import { spawnItemFx } from "~test/support/spawnItemFx";
import { useGameFx } from "~test/support/useGameFx";
import {
	createTimeOutcomeConfigFn,
	tableFn,
	timeFn,
} from "~test/game-tick/fx/timeOutcome.test/fixture";

// Ordinary settlement must roll back clock changes and keep every unrelated simulation owner intact.
it("orders world assignments atomically, retains unchanged identity, and exposes one committed clock to global and owned Spaces", () => {
	const config = createTimeOutcomeConfigFn("job");
	const location = {
		scope: "board" as const,
		space: readSpaceInstanceIdFn({
			spaceUid: "home",
		}),
		position: {
			x: 0,
			y: 0,
		},
	};
	const settleFx = (outcome: readonly OutcomeSchema.Type[]) =>
		modifyRuntimeFx((runtime) =>
			Effect.gen(function* () {
				const item = runtime.items.find(({ id }) => id === "clock");
				if (item === undefined) throw new Error("Missing clock owner.");
				const result = yield* attemptImmediateLineFx({
					definitions: item.item,
					subjectItemId: item.id,
					runtime,
					origin: location,
					randomSeed: "time-outcome",
					candidates: [
						{
							weight: 1,
							executionUid: "time-contract",
							line: {
								uid: "time-contract",
								title: "Time contract",
								input: [],
								...constantLineConditions,
								outcome: tableFn(outcome),
							},
						},
					],
				});
				return [
					result,
					result.runtime,
					result.facts,
				] as const;
			}),
		);
	Effect.runSync(
		Effect.gen(function* () {
			yield* startFx();
			for (const [index, [id, itemUid]] of [
				[
					"clock",
					"forge",
				],
				[
					"worker",
					"tool",
				],
				[
					"traveller",
					"water",
				],
			].entries()) {
				yield* spawnItemFx({
					id,
					itemUid,
					location: {
						...location,
						position: {
							x: index * 2,
							y: 0,
						},
					},
				});
			}
			yield* startLineFx({
				ownerItemId: "worker",
				executionUid: readItemLineUseUidFn({
					type: "production",
					uid: "work",
				}),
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
			const inventory = yield* modifyRuntimeFx((runtime) =>
				Effect.gen(function* () {
					const initialized = yield* resolveSpaceInstanceFx({
						ownerItemId: "clock",
						spaceUid: "home",
						runtime,
					});
					if (initialized === undefined) throw new Error("Missing Inventory owner.");
					return [
						initialized.space,
						{
							...initialized.runtime,
							items: initialized.runtime.items.map((item) =>
								item.id !== "traveller"
									? item
									: {
											...item,
											location: {
												scope: "delivery" as const,
												phase: "returning" as const,
												generation: 1,
												remainingDurationMs: 10000,
												origin: {
													...location,
													position: {
														x: 4,
														y: 0,
													},
												},
												returnFrom: location,
											},
										},
							),
						},
					] as const;
				}),
			);
			const before = yield* readRuntimeFx();
			const beforeTransition = yield* (yield* CommittedTransitionsFx).read;
			const noon = yield* readTileLightingFx(location);
			const blocked = yield* settleFx([
				timeFn(360),
				timeFn(0),
				{
					type: "item",
					subject: "item" as const,
					itemUid: "tool",
					quantity: {
						min: 99,
						max: 99,
					},
					placement: "drop",
					...constantOutcomeConditions,
				},
			]);
			expect(blocked.type).toBe("block");
			expect(yield* readRuntimeFx()).toBe(before);
			expect(yield* (yield* CommittedTransitionsFx).read).toBe(beforeTransition);
			const assigned = yield* settleFx([
				timeFn(360),
				timeFn(720),
				timeFn(0),
			]);
			expect(assigned.type).toBe("success");
			const after = yield* readRuntimeFx();
			expect(after.time).toBe(0);
			expect({
				...after,
				time: before.time,
			}).toEqual(before);
			expect(after.items).toBe(before.items);
			expect(after.jobs).toBe(before.jobs);
			expect(after.atmosphereBySpace).toBe(before.atmosphereBySpace);
			expect(after.cheats).toEqual({
				enabled: false,
				everEnabled: false,
				speedUpGameplay: false,
			});
			const transition = yield* (yield* CommittedTransitionsFx).read;
			const repeated = yield* settleFx([
				timeFn(0),
			]);
			expect(repeated.type).toBe("noop");
			expect(yield* readRuntimeFx()).toBe(after);
			expect(yield* (yield* CommittedTransitionsFx).read).toBe(transition);
			for (const space of [
				location.space,
				remote,
				inventory,
			]) {
				const light = yield* readTileLightingFx({
					...location,
					space,
				});
				expect(light.time).toBe(0);
				expect(light.illuminance).toBeLessThan(noon.illuminance);
				expect(light.atmosphere.bodies).not.toEqual(noon.atmosphere.bodies);
			}
		}).pipe(
			useGameFx({
				config,
			}),
		),
	);
});
