import { Effect } from "effect";
import { expect, it } from "vitest";
import { createEngineFixtureFx } from "~test/engine-worker/support/createEngineFixtureFx";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { decodeSerakkiSaveFx } from "~/game-persistence/fx/decodeSerakkiSaveFx";
import { encodeSerakkiSaveFn } from "~/game-persistence/fn/encodeSerakkiSaveFn";
import type { CheckpointSchema } from "~/game-persistence/schema/CheckpointSchema";
import { JobTestUids as U } from "~test/production-job/support/jobTestConfig";
import {
	createTimeOutcomeConfigFn,
	TimeOutcomeUids as T,
	type TimeOutcomePath,
} from "./timeOutcome.test/fixture";

it.each<TimeOutcomePath>([
	"job",
	"interval",
])(
	"retains a %s Time assignment with pinned gates, later observations and deterministic replay",
	async (path) => {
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
		await Effect.runPromise(
			Effect.scoped(
				Effect.gen(function* () {
					const prepared = prepareGameConfigFn(config);
					const initial = yield* createEngineFixtureFx({
						config: prepared,
					});
					expect(
						initial.commandFn({
							op: "game.start",
							payload: {},
						}).outcome.kind,
					).toBe("ok");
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
					expect(
						initial.commandFn({
							op: "production.start",
							payload: {
								origin: {
									kind: "tool",
								},
								ownerItemId: tool.id,
								productionUid: T.work,
							},
						}).outcome.kind,
					).toBe("ok");
					if (path === "job")
						expect(
							initial.commandFn({
								op: "production.start",
								payload: {
									origin: {
										kind: "tool",
									},
									ownerItemId: forge.id,
									productionUid: T.setTime,
								},
							}).outcome.kind,
						).toBe("ok");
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
										duration: 1,
										elapsed: 0,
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
						expect(
							engine.commandFn({
								op: "simulation.advance",
								payload: {
									steps,
								},
							}).outcome.kind,
						).toBe("ok");
						return engine.readCheckpointFn();
					});
					const first = yield* replayFx(seed, 1);
					expect(first.state.time).toBe(720.0375);
					if (path === "job") {
						const sameStart = {
							...first,
							state: {
								...first.state,
								time: seed.state.time,
							},
						};
						expect((yield* replayFx(sameStart, 1)).state.time).toBe(
							sameStart.state.time,
						);
					}
					const assigned = yield* replayFx(first, 1);
					expect(assigned.state.time).toBe(720);
					expect(assigned.state.cheats).toEqual({
						everEnabled: false,
						speedUpGameplay: false,
					});
					expect(
						assigned.state.items.find(({ id }) => id === water.id)?.counters?.[T.seen],
					).toEqual({
						min: 0,
						max: 10,
						value: 1,
					});
					expect(
						assigned.state.jobs.find(({ ownerItemId }) => ownerItemId === tool.id)
							?.remainingMs,
					).toBe(9800);
					expect(
						assigned.state.items.find(({ id }) => id === tool.id)?.schedule,
					).toMatchObject({
						[T.phase]: {
							remainingMs: 9800,
						},
						[T.interval]: {
							remainingMs: 9800,
						},
					});
					expect(assigned.state.atmosphereBySpace?.[remote.id]?.transition?.elapsed).toBe(
						0.075,
					);
					const decoded = yield* decodeSerakkiSaveFx(
						encodeSerakkiSaveFn({
							version: "1.0",
							checkpoint: assigned,
						}),
					);
					expect(decoded.checkpoint).toEqual(assigned);
					const resumed = yield* replayFx(decoded.checkpoint, 1);
					const next = yield* replayFx(assigned, 1);
					const grouped = yield* replayFx(seed, 3);
					expect(resumed).toEqual(next);
					expect(grouped.random).toEqual(next.random);
					expect(grouped.identityCursor).toBe(next.identityCursor);
					expect(next.sequence).toBe(grouped.sequence + 2);
					expect(next.state.time).toBe(720.0375);
					expect(
						next.state.items.find(({ id }) => id === water.id)?.counters?.[T.seen],
					).toEqual({
						min: 0,
						max: 10,
						value: 1,
					});
					expect(grouped.state).toEqual(next.state);
				}),
			),
		);
	},
);
