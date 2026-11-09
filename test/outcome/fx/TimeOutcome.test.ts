import { Effect } from "effect";
import { expect, it } from "vitest";
import { CommittedTransitionsFx } from "~/game-runtime/context/CommittedTransitionsFx";
import { modifyRuntimeFx } from "~/game-runtime/fx/modifyRuntimeFx";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import { startFx } from "~/game-start/fx/startFx";
import { GameConfigFx } from "~/game-config/context/GameConfigFx";
import { readSpaceAtmosphereFn } from "~/atmosphere/fn/readSpaceAtmosphereFn";
import { sampleAtmosphereEnvironmentFn } from "~/atmosphere/fn/sampleAtmosphereEnvironmentFn";
import { attemptOutcomePlanFx } from "~/outcome/fx/attemptOutcomePlanFx";
import type { OutcomeSchema } from "~/outcome/schema/OutcomeSchema";
import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { resolveSpaceInstanceFx } from "~/space/fx/resolveSpaceInstanceFx";

import { startLineFx } from "~test/production-job/support/startLineTestFx";
import { spawnItemFx } from "~test/support/spawnItemFx";
import { useGameFx } from "~test/support/useGameFx";
import {
	createTimeOutcomeConfigFn,
	tableFn,
	timeFn,
} from "~test/game-tick/fx/timeOutcome.test/fixture";
import { selectionFn, settleFx as settleAtmosphereFx } from "./AtmosphereOutcome.test/fixture";

// Ordinary settlement must roll back clock changes and keep every unrelated simulation owner intact.
it("orders world assignments atomically, retains unchanged identity, and exposes one committed clock to global and owned Spaces", () => {
	const config = createTimeOutcomeConfigFn("job");
	const location = {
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
				const result = yield* attemptOutcomePlanFx({
					definitions: item.item,
					subject: item,
					runtime,
					origin: location,
					randomSeed: "time-outcome",
					outcome: tableFn(outcome),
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
				productionUid: "work",
			});
			const remote = readSpaceInstanceIdFn({
				spaceUid: "remote",
			});
			yield* settleAtmosphereFx(
				[
					selectionFn("storm", 1),
				],
				remote,
			);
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
												...location,
												space: initialized.space,
											},
										},
							),
						},
					] as const;
				}),
			);
			const before = yield* readRuntimeFx();
			expect(before.atmosphereBySpace?.[remote]).toMatchObject({
				atmosphereUid: "storm",
				transition: {
					elapsed: 0,
					duration: 1,
				},
			});
			const beforeTransition = yield* (yield* CommittedTransitionsFx).read;
			const preparedConfig = yield* GameConfigFx;
			const noon = sampleAtmosphereEnvironmentFn(
				readSpaceAtmosphereFn({
					config: preparedConfig,
					runtime: before,
					space: location.space,
				}),
				before.time,
			);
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
				},
			]);
			expect(blocked.facts).toEqual([]);
			expect(yield* readRuntimeFx()).toBe(before);
			expect(yield* (yield* CommittedTransitionsFx).read).toBe(beforeTransition);
			const assigned = yield* settleFx([
				timeFn(360),
				timeFn(720),
				timeFn(0),
			]);
			const after = yield* readRuntimeFx();
			expect(assigned.runtime).toBe(after);
			expect(assigned.facts).toEqual([]);
			expect(after.time).toBe(0);
			expect({
				...after,
				time: before.time,
			}).toEqual(before);
			expect(after.items).toBe(before.items);
			expect(after.jobs).toBe(before.jobs);
			expect(after.atmosphereBySpace).toBe(before.atmosphereBySpace);
			expect(after.cheats).toEqual({
				everEnabled: false,
				speedUpGameplay: false,
			});
			const transition = yield* (yield* CommittedTransitionsFx).read;
			const repeated = yield* settleFx([
				timeFn(0),
			]);
			expect(repeated.runtime).toBe(after);
			expect(repeated.facts).toEqual([]);
			expect(yield* readRuntimeFx()).toBe(after);
			expect(yield* (yield* CommittedTransitionsFx).read).toBe(transition);
			for (const space of [
				location.space,
				remote,
				inventory,
			]) {
				const environment = sampleAtmosphereEnvironmentFn(
					readSpaceAtmosphereFn({
						config: preparedConfig,
						runtime: after,
						space,
					}),
					after.time,
				);
				expect(environment.board.intensity).toBeLessThan(noon.board.intensity);
				expect(environment.bodies).not.toEqual(noon.bodies);
			}
		}).pipe(
			useGameFx({
				config,
			}),
		),
	);
});
