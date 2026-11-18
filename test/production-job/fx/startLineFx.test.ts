import { Effect } from "effect";
import { describe, expect, it } from "vitest";
import { createEngineFixtureFx } from "~test/engine-worker/support/createEngineFixtureFx";
import { createJobTestConfig, JobTestUids as U } from "~test/production-job/support/jobTestConfig";
import { EngineErrorCode } from "~/engine-worker/constant/EngineErrorCode";
import { Skb2 } from "~/engine-worker/constant/Skb2";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";

const configFn = (stock: number) => {
	const config = createJobTestConfig();
	const home = config.spaces.find(({ uid }) => uid === U.home);
	if (home === undefined) throw new Error("Paid work fixture lost its home.");
	home.board = [
		{
			itemUid: U.forge,
			x: 0,
			y: 0,
		},
		...Array.from(
			{
				length: stock,
			},
			(_, index) => ({
				itemUid: U.water,
				x: 1 + (index % 3),
				y: Math.floor(index / 3),
			}),
		),
		{
			itemUid: U.tool,
			x: 4,
			y: 1,
		},
	];
	const production = config.items[U.forge]?.production;
	if (production === undefined) throw new Error("Paid work fixture lost its recipes.");
	production.lines.push({
		...production.lines[0],
		uid: U.slowLine,
		runtimeMs: 3000,
	});
	return prepareGameConfigFn(config);
};

describe("paid Production admission", () => {
	it("atomically pays a complete recipe and publishes one already-running Job", async () => {
		await Effect.runPromise(
			Effect.scoped(
				Effect.gen(function* () {
					const config = configFn(6);
					const engine = yield* createEngineFixtureFx({
						config,
					});
					expect(
						engine.commandFn({
							op: "game.start",
							payload: {},
						}).outcome.kind,
					).toBe("ok");
					const before = engine.readCheckpointFn();
					const owner = before.state.items.find(({ itemUid }) => itemUid === U.forge);
					if (owner === undefined) throw new Error("Paid work fixture lost its owner.");
					const reply = engine.commandFn({
						op: "production.start",
						payload: {
							origin: {
								kind: "tool",
							},
							ownerItemId: owner.id,
							productionUid: U.line,
						},
					});
					expect(reply.outcome.kind).toBe("ok");
					const paid = engine.readCheckpointFn();
					expect(paid.state.jobs).toHaveLength(1);
					const job = paid.state.jobs[0];
					if (job === undefined) throw new Error("Accepted Production lost its Job.");
					expect(job).toMatchObject({
						ownerItemId: owner.id,
						productionUid: U.line,
						durationMs: 1000,
						remainingMs: 1000,
					});
					expect(
						paid.state.items.filter(({ itemUid }) => itemUid === U.water),
					).toHaveLength(3);
					expect(reply.events).toContainEqual(
						expect.objectContaining({
							type: "job:started",
							jobId: job.id,
							ownerItemId: owner.id,
							productionUid: U.line,
						}),
					);
					expect(
						reply.events.filter(
							(event) =>
								typeof event === "object" &&
								event !== null &&
								"type" in event &&
								event.type === "item:consumed",
						),
					).toHaveLength(3);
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
							op: "simulation.advance",
							payload: {
								steps: 10,
							},
						}).outcome.kind,
					).toBe("ok");
					const completed = restored.readCheckpointFn();
					expect(completed.state.jobs).toEqual([]);
					expect(completed.state.items).toEqual(paid.state.items);
					expect(
						before.state.items.filter(({ itemUid }) => itemUid === U.water),
					).toHaveLength(6);
					expect(paid.state.jobs[0]?.remainingMs).toBe(1000);
					expect(
						restored.commandFn({
							op: "production.start",
							payload: {
								origin: {
									kind: "tool",
								},
								ownerItemId: owner.id,
								productionUid: U.slowLine,
							},
						}).outcome.kind,
					).toBe("ok");
					const slow = restored.readCheckpointFn();
					expect(slow.state.jobs[0]).toMatchObject({
						productionUid: U.slowLine,
						durationMs: 3000,
						remainingMs: 3000,
					});
					expect(slow.state.items.some(({ itemUid }) => itemUid === U.water)).toBe(false);
					expect(
						restored.commandFn({
							op: "simulation.advance",
							payload: {
								steps: 30,
							},
						}).outcome.kind,
					).toBe("ok");
					expect(restored.readCheckpointFn().state.jobs).toEqual([]);
				}),
			),
		);
	});

	it("rejects incomplete material without retaining intent or starting when later stock arrives", async () => {
		await Effect.runPromise(
			Effect.scoped(
				Effect.gen(function* () {
					const engine = yield* createEngineFixtureFx({
						config: configFn(0),
					});
					expect(
						engine.commandFn({
							op: "game.start",
							payload: {},
						}).outcome.kind,
					).toBe("ok");
					const before = engine.readCheckpointFn();
					const owner = before.state.items.find(({ itemUid }) => itemUid === U.forge);
					if (owner === undefined) throw new Error("Paid work fixture lost its owner.");
					const start = {
						op: "production.start" as const,
						payload: {
							origin: {
								kind: "tool",
							},
							ownerItemId: owner.id,
							productionUid: U.line,
						},
					};
					expect(engine.commandFn(start).outcome).toMatchObject({
						kind: "error",
						error: expect.arrayContaining([
							EngineErrorCode.LineRunUnavailableError,
						]),
					});
					expect(engine.readCheckpointFn()).toEqual(before);
					for (let x = 1; x <= 3; x++)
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
					expect(engine.readCheckpointFn().state.jobs).toEqual([]);
					expect(engine.commandFn(start).outcome.kind).toBe("ok");
					expect(engine.readCheckpointFn().state.jobs[0]?.remainingMs).toBe(1000);
					expect(
						engine
							.readCheckpointFn()
							.state.items.some(({ itemUid }) => itemUid === U.water),
					).toBe(false);
				}),
			),
		);
	});

	it("rejects a second start on a busy owner without spending more inputs", async () => {
		await Effect.runPromise(
			Effect.scoped(
				Effect.gen(function* () {
					const engine = yield* createEngineFixtureFx({
						config: configFn(6),
					});
					expect(
						engine.commandFn({
							op: "game.start",
							payload: {},
						}).outcome.kind,
					).toBe("ok");
					const owner = engine
						.readCheckpointFn()
						.state.items.find(({ itemUid }) => itemUid === U.forge);
					if (owner === undefined) throw new Error("Paid work fixture lost its owner.");
					const start = {
						op: "production.start" as const,
						payload: {
							origin: {
								kind: "tool",
							},
							ownerItemId: owner.id,
							productionUid: U.line,
						},
					};
					expect(engine.commandFn(start).outcome.kind).toBe("ok");
					const before = engine.readCheckpointFn();
					expect(engine.commandFn(start).outcome).toMatchObject({
						kind: "error",
						error: [
							EngineErrorCode.JobOwnerBusyError,
							[
								Skb2.FailureField.ownerItemId,
								owner.id,
							],
							[
								Skb2.FailureField.jobIds,
								[
									before.state.jobs[0]?.id,
								],
							],
						],
					});
					expect(engine.readCheckpointFn()).toEqual(before);
				}),
			),
		);
	});
});
