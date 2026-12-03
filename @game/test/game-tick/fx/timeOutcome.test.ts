import { withTestSpaceEntrancesFn } from "~test/game-config/support/withTestSpaceEntrancesFn";
import { expect, it } from "@effect/vitest";
import { Effect } from "effect";
import {
	createEngineFixtureFx,
	createStartedEngineFixtureFx,
} from "~test/engine-worker/support/createEngineFixtureFx";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import type { CheckpointSchema } from "~/game-persistence/schema/CheckpointSchema";
import { JobTestUids as U } from "~test/production-job/support/jobTestConfig";
import {
	createTimeOutcomeConfigFn,
	TimeOutcomeUids as T,
	type TimeOutcomePath,
} from "./timeOutcome.test/fixture";

it.effect.each<TimeOutcomePath>([
	"job",
	"interval",
])(
	"retains a %s Time assignment with pinned gates, later observations and deterministic replay",
	(path) =>
		Effect.gen(function* () {
			const config = createTimeOutcomeConfigFn(path);
			const home = config.spaces.find(({ uid }) => uid === U.home);
			if (home === undefined) throw new Error("Time fixture has no home.");
			home.board = [
				{
					itemUid: U.forge,
					x: 0,
					y: 0,
				},
				{
					itemUid: U.water,
					x: 1,
					y: 0,
				},
				{
					itemUid: U.tool,
					x: 2,
					y: 0,
				},
			];
			const prepared = prepareGameConfigFn(
				withTestSpaceEntrancesFn(config, [
					U.remote,
				]),
			);
			const initial = yield* createStartedEngineFixtureFx({
				config: prepared,
			});
			const born = initial.readCheckpointFn();
			const forge = born.state.items.find(({ itemUid }) => itemUid === U.forge);
			const water = born.state.items.find(({ itemUid }) => itemUid === U.water);
			const tool = born.state.items.find(({ itemUid }) => itemUid === U.tool);
			const remote = born.state.spaces.find(
				({ ownerId, creatingDef }) => ownerId === 0 && creatingDef === U.remote,
			);
			if (
				forge === undefined ||
				water === undefined ||
				tool === undefined ||
				remote === undefined
			)
				throw new Error("Time participants are absent.");
			initial.resultFn(initial.startLineFn(tool.id, T.work));
			if (path === "job") initial.resultFn(initial.startLineFn(forge.id, T.setTime));
			const paid = initial.readCheckpointFn();
			const seed = {
				...paid,
				state: {
					...paid.state,
					atmosphereBySpace: {
						[remote.id]: {
							atmosphereUid: T.storm,
							transition: {
								fromAtmosphereUid: U.atmosphere,
								durationMs: 60_000,
								elapsedMs: 0,
							},
						},
					},
				},
			};
			const replayFx = Effect.fn(function* (
				checkpoint: CheckpointSchema.Type,
				steps: number,
			) {
				const engine = yield* createEngineFixtureFx({
					config: prepared,
					initial: {
						kind: "restore",
						checkpoint,
					},
				});
				expect(engine.readCheckpointFn()).toEqual(checkpoint);
				engine.resultFn(engine.advanceFn(steps));
				return engine.readCheckpointFn();
			});
			const first = yield* replayFx(seed, 1);
			expect(first.state.timeOfDayMs).toBe(43_202_250);
			if (path === "job") {
				const sameStart = {
					...first,
					state: {
						...first.state,
						timeOfDayMs: seed.state.timeOfDayMs,
					},
				};
				expect((yield* replayFx(sameStart, 1)).state.timeOfDayMs).toBe(
					sameStart.state.timeOfDayMs,
				);
			}
			const assigned = yield* replayFx(first, 1);
			expect(assigned.state.timeOfDayMs).toBe(43_200_000);
			expect(
				assigned.state.items.find(({ id }) => id === water.id)?.counters?.[T.seen],
			).toEqual({
				min: 0,
				max: 10,
				value: 1,
			});
			expect(
				assigned.state.jobs.find(({ ownerItemId }) => ownerItemId === tool.id)?.remainingMs,
			).toBe(9800);
			expect(assigned.state.items.find(({ id }) => id === tool.id)?.schedule).toMatchObject({
				[T.phase]: {
					remainingMs: 9800,
				},
				[T.interval]: {
					remainingMs: 9800,
				},
			});
			expect(assigned.state.atmosphereBySpace?.[remote.id]?.transition?.elapsedMs).toBe(
				4_500,
			);
			const next = yield* replayFx(assigned, 1);
			const grouped = yield* replayFx(seed, 3);
			expect(grouped.random).toEqual(next.random);
			expect(grouped.identityCursor).toBe(next.identityCursor);
			expect(next.sequence).toBe(grouped.sequence + 2);
			expect(next.state.timeOfDayMs).toBe(43_202_250);
			expect(next.state.items.find(({ id }) => id === water.id)?.counters?.[T.seen]).toEqual({
				min: 0,
				max: 10,
				value: 1,
			});
			expect(grouped.state).toEqual(next.state);
		}),
);
