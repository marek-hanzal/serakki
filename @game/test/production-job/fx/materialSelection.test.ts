import { Effect } from "effect";
import { expect, it } from "vitest";
import { createEngineFixtureFx } from "~test/engine-worker/support/createEngineFixtureFx";
import { JobTestUids as U } from "~test/production-job/support/jobTestConfig";
import { EngineErrorCode } from "~/engine-worker/constant/EngineErrorCode";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { createConfigFn, MaterialSelectionUids as M } from "./materialSelection.test/fixture";

const configFn = (quantity: number) => {
	const config = createConfigFn(quantity);
	const home = config.spaces.find(({ uid }) => uid === U.home);
	if (home === undefined) throw new Error("Material selection fixture lost its home.");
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
	];
	return prepareGameConfigFn(config);
};

it("consumes the exact complete Board cohort at start and never charges late supply after hydration", async () => {
	await Effect.runPromise(
		Effect.scoped(
			Effect.gen(function* () {
				const config = configFn(1);
				const engine = yield* createEngineFixtureFx({
					config,
				});
				expect(
					engine.commandFn({
						op: "game.start",
						payload: {},
					}).outcome.kind,
				).toBe("ok");
				const initial = engine.readCheckpointFn();
				const owner = initial.state.items.find(({ itemUid }) => itemUid === U.forge);
				const selected = initial.state.items.find(({ itemUid }) => itemUid === U.water);
				if (owner === undefined || selected === undefined)
					throw new Error("Material selection fixture lost its stock.");
				const start = {
					op: "production.start" as const,
					payload: {
						origin: {
							kind: "tool",
						},
						ownerItemId: owner.id,
						productionUid: M.work,
					},
				};
				expect(engine.commandFn(start).outcome.kind).toBe("ok");
				const paid = engine.readCheckpointFn();
				expect(paid.state.jobs[0]?.remainingMs).toBe(2000);
				expect(paid.state.items.some(({ id }) => id === selected.id)).toBe(false);
				const restored = yield* createEngineFixtureFx({
					config,
					initial: {
						kind: "restore",
						checkpoint: paid,
					},
				});
				expect(restored.readCheckpointFn()).toEqual(paid);
				expect(
					restored.commandFn({
						op: "cheat.spawnItem",
						payload: {
							itemUid: U.water,
							origin: {
								space: owner.location.space,
								position: {
									x: 4,
									y: 0,
								},
							},
						},
					}).outcome.kind,
				).toBe("ok");
				const late = restored
					.readCheckpointFn()
					.state.items.find(({ itemUid }) => itemUid === U.water);
				if (late === undefined)
					throw new Error("Material selection fixture lost its late stock.");
				expect(
					restored.commandFn({
						op: "simulation.advance",
						payload: {
							steps: 20,
						},
					}).outcome.kind,
				).toBe("ok");
				const completed = restored.readCheckpointFn();
				expect(completed.state.jobs).toEqual([]);
				expect(
					completed.state.items.find(({ id }) => id === late.id)?.location.position.x,
				).toBe(4);
				expect(restored.commandFn(start).outcome.kind).toBe("ok");
				expect(
					restored.readCheckpointFn().state.items.some(({ id }) => id === late.id),
				).toBe(false);
			}),
		),
	);
});

it("leaves an incomplete recipe wholly unclaimed so a competing owner can use its stock", async () => {
	await Effect.runPromise(
		Effect.scoped(
			Effect.gen(function* () {
				const engine = yield* createEngineFixtureFx({
					config: configFn(2),
				});
				expect(
					engine.commandFn({
						op: "game.start",
						payload: {},
					}).outcome.kind,
				).toBe("ok");
				const before = engine.readCheckpointFn();
				const owner = before.state.items.find(({ itemUid }) => itemUid === U.forge);
				if (owner === undefined)
					throw new Error("Material selection fixture lost its owner.");
				const start = {
					op: "production.start" as const,
					payload: {
						origin: {
							kind: "tool",
						},
						ownerItemId: owner.id,
						productionUid: M.work,
					},
				};
				expect(engine.commandFn(start).outcome).toMatchObject({
					kind: "error",
					error: expect.arrayContaining([
						EngineErrorCode.LineRunUnavailableError,
					]),
				});
				expect(engine.readCheckpointFn()).toEqual(before);
				expect(
					engine.commandFn({
						op: "cheat.spawnItem",
						payload: {
							itemUid: U.forge,
							origin: {
								space: owner.location.space,
								position: {
									x: 3,
									y: 1,
								},
							},
						},
					}).outcome.kind,
				).toBe("ok");
				const competitor = engine
					.readCheckpointFn()
					.state.items.find(({ id, itemUid }) => id !== owner.id && itemUid === U.forge);
				if (competitor === undefined)
					throw new Error("Material selection fixture lost its competitor.");
				expect(
					engine.commandFn({
						op: "production.start",
						payload: {
							origin: {
								kind: "tool",
							},
							ownerItemId: competitor.id,
							productionUid: M.small,
						},
					}).outcome.kind,
				).toBe("ok");
				expect(
					engine
						.readCheckpointFn()
						.state.items.some(({ itemUid }) => itemUid === U.water),
				).toBe(false);
				for (const x of [
					1,
					2,
				])
					expect(
						engine.commandFn({
							op: "cheat.spawnItem",
							payload: {
								itemUid: U.water,
								origin: {
									space: owner.location.space,
									position: {
										x,
										y: 0,
									},
								},
							},
						}).outcome.kind,
					).toBe("ok");
				expect(
					engine.commandFn({
						op: "simulation.advance",
						payload: {
							steps: 1,
						},
					}).outcome.kind,
				).toBe("ok");
				expect(engine.readCheckpointFn().state.jobs).toHaveLength(1);
				expect(engine.commandFn(start).outcome.kind).toBe("ok");
				const paid = engine.readCheckpointFn();
				expect(paid.state.jobs.map(({ ownerItemId }) => ownerItemId)).toEqual([
					competitor.id,
					owner.id,
				]);
				expect(paid.state.items.some(({ itemUid }) => itemUid === U.water)).toBe(false);
			}),
		),
	);
});

it("resolves fresh stock on an explicit retry after previous supply was lost", async () => {
	await Effect.runPromise(
		Effect.scoped(
			Effect.gen(function* () {
				const engine = yield* createEngineFixtureFx({
					config: configFn(1),
				});
				expect(
					engine.commandFn({
						op: "game.start",
						payload: {},
					}).outcome.kind,
				).toBe("ok");
				const initial = engine.readCheckpointFn();
				const owner = initial.state.items.find(({ itemUid }) => itemUid === U.forge);
				const lost = initial.state.items.find(({ itemUid }) => itemUid === U.water);
				if (owner === undefined || lost === undefined)
					throw new Error("Material selection fixture lost its initial stock.");
				expect(
					engine.commandFn({
						op: "cheat.removeItem",
						payload: {
							origin: {
								kind: "tool",
							},
							item: {
								itemId: lost.id,
								revision: lost.revision,
							},
						},
					}).outcome.kind,
				).toBe("ok");
				const start = {
					op: "production.start" as const,
					payload: {
						origin: {
							kind: "tool",
						},
						ownerItemId: owner.id,
						productionUid: M.work,
					},
				};
				expect(engine.commandFn(start).outcome).toMatchObject({
					kind: "error",
					error: expect.arrayContaining([
						EngineErrorCode.LineRunUnavailableError,
					]),
				});
				expect(
					engine.commandFn({
						op: "cheat.spawnItem",
						payload: {
							itemUid: U.water,
							origin: {
								space: owner.location.space,
								position: {
									x: 4,
									y: 0,
								},
							},
						},
					}).outcome.kind,
				).toBe("ok");
				expect(
					engine.commandFn({
						op: "simulation.advance",
						payload: {
							steps: 1,
						},
					}).outcome.kind,
				).toBe("ok");
				expect(engine.readCheckpointFn().state.jobs).toEqual([]);
				expect(engine.commandFn(start).outcome.kind).toBe("ok");
				expect(engine.readCheckpointFn().state.jobs).toHaveLength(1);
				expect(
					engine
						.readCheckpointFn()
						.state.items.some(({ itemUid }) => itemUid === U.water),
				).toBe(false);
			}),
		),
	);
});
