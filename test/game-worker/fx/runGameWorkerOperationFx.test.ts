import { Effect, Exit } from "effect";
import { describe, expect, it } from "vitest";
import { createJobTestConfig, JobTestUids as U } from "~test/production-job/support/jobTestConfig";
import {
	createSessionFixtureFx,
	createSessionOpenFn,
} from "~test/game-session/fx/createGameSession.test/fixture";
import type { GameWorkerExecution } from "~/game-worker/type/GameWorkerExecution";
import { readGameWorkerOriginErrorFn } from "~/game-worker/fn/readGameWorkerOriginErrorFn";
import { GameWorkerProtocolSchema } from "~/game-worker/schema/GameWorkerProtocolSchema";

const hidden = 104,
	disabled = 105;
const configFn = () => {
	const config = createJobTestConfig();
	const owner = config.items[U.forge];
	const original = owner.production?.lines[0];
	if (original === undefined) throw new Error("Missing authored Line.");
	owner.production = {
		lines: [
			{
				...original,
				input: [],
				runWhile: undefined,
				runtimeMs: 1000,
			},
			{
				...original,
				uid: hidden,
				input: [],
				runWhile: undefined,
				visible: 1003,
				runtimeMs: 1000,
			},
			{
				...original,
				uid: disabled,
				input: [],
				runWhile: 1003,
				runtimeMs: 1000,
			},
		],
	};
	config.spaces[0]!.board = [
		{
			itemUid: U.forge,
			x: 0,
			y: 0,
		},
	];
	config.start.initialSpaceUids.push(U.remote);
	return config;
};
const fixtureFx = (config = configFn()) =>
	Effect.gen(function* () {
		const fixture = yield* createSessionFixtureFx({
			open: createSessionOpenFn(config),
		});
		const initial = yield* fixture.checkpointFx;
		const owner = initial.state.items.find(({ itemUid }) => itemUid === U.forge);
		const remote = initial.state.spaces.find(({ creatingDef }) => creatingDef === U.remote);
		if (owner === undefined || remote === undefined) throw new Error("Missing authored world.");
		fixture.execution.setSelectionFn({
			viewRevision: 1,
			boardObservationRevision: 1,
			detail: {
				watchId: 9,
				target: {
					kind: "instance",
					itemId: owner.id,
				},
			},
		});
		const ownerIdentity = {
			itemUid: owner.itemUid,
			location: owner.location,
		};
		// Origin admission occurs when the intent enters the host. The deferred engine
		// operation independently rechecks its exact live owner and control when executed.
		const requestFx = (operation: GameWorkerExecution.Operation, manual = true) => {
			const context = fixture.execution.readSnapshotFn();
			const error = readGameWorkerOriginErrorFn({
				operation,
				context: {
					boardEpoch: context.boardEpoch,
					currentSpace: context.session.currentSpace,
					detailWatchId: context.detail.watchId,
					detailOwnerItemId: context.detail.ownerItemId,
				},
			});
			return error === null
				? fixture.execution.executeFx(
						operation,
						{
							manual,
							ephemeral: true,
						},
						() => true,
					)
				: Effect.fail(error);
		};
		const start = (productionUid: number = U.line) => ({
			op: "production.start" as const,
			payload: {
				origin: {
					kind: "tool" as const,
				},
				ownerItemId: owner.id,
				productionUid,
			},
		});
		const detail = {
			kind: "detail" as const,
			watchId: 9,
		};
		return {
			...fixture,
			owner,
			ownerIdentity,
			remote,
			requestFx,
			start,
			detail,
		};
	});
const failureFn = (exit: Exit.Exit<unknown, unknown>) => {
	if (Exit.isSuccess(exit)) throw new Error("Expected refused command.");
	const reason = exit.cause.reasons[0];
	if (reason?._tag !== "Fail") throw new Error("Expected typed command failure.");
	return reason.error;
};
describe("C++ Worker finite operation admission", () => {
	it("rejects retired UI intent, enforces visible controls, and retains tool domain admission", async () => {
		await Effect.runPromise(
			Effect.scoped(
				Effect.gen(function* () {
					const f = yield* fixtureFx();
					const before = yield* f.checkpointFx;
					const payload = {
						ownerItemId: f.owner.id,
						ownerIdentity: f.ownerIdentity,
						productionUid: U.line,
					};
					expect(
						failureFn(
							yield* Effect.exit(
								f.requestFx({
									op: "production.start",
									payload: {
										...payload,
										origin: {
											kind: "board",
											boardEpoch: f.execution.readSnapshotFn().boardEpoch + 1,
										},
									},
								}),
							),
						),
					).toMatchObject({
						code: "retired-view",
					});
					expect(
						failureFn(
							yield* Effect.exit(
								f.requestFx({
									op: "production.start",
									payload: {
										...payload,
										ownerItemId: Number.MAX_SAFE_INTEGER,
										origin: f.detail,
									},
								}),
							),
						),
					).toMatchObject({
						code: "retired-view",
					});
					expect(
						failureFn(
							yield* Effect.exit(
								f.requestFx({
									op: "production.start",
									payload: {
										...payload,
										productionUid: hidden,
										origin: f.detail,
									},
								}),
							),
						),
					).toMatchObject({
						code: "control-unavailable",
					});
					expect(yield* f.checkpointFx).toEqual(before);
					expect(
						failureFn(yield* Effect.exit(f.requestFx(f.start(disabled)))),
					).toMatchObject({
						code: "admission-rejected",
						domainTag: "LineRunUnavailableError",
						itemId: f.owner.id,
						productionUid: disabled,
					});
					expect(yield* f.requestFx(f.start(hidden))).toMatchObject({
						op: "production.start",
						value: {
							productionUid: hidden,
						},
					});
					expect((yield* f.checkpointFx).state.jobs).toHaveLength(1);
					expect(f.execution.readSnapshotFn().fatal).toBeNull();
				}),
			),
		);
	});
	it("rechecks the exact queued producer and Line without revoking an admitted Board origin", async () => {
		for (const change of [
			"relocation",
			"visibility",
			"navigation",
		] as const) {
			const config = configFn();
			config.items[U.forge].production!.lines[0]!.visible = 1001;
			await Effect.runPromise(
				Effect.scoped(
					Effect.gen(function* () {
						const f = yield* fixtureFx(config);
						const accepted = f.requestFx({
							op: "production.start",
							payload: {
								ownerItemId: f.owner.id,
								ownerIdentity: f.ownerIdentity,
								productionUid: U.line,
								origin:
									change === "navigation"
										? {
												kind: "board",
												boardEpoch: f.execution.readSnapshotFn().boardEpoch,
											}
										: f.detail,
							},
						});
						if (change === "relocation")
							yield* f.commandFx({
								op: "studio.relocateItem",
								payload: {
									itemId: f.owner.id,
									location: {
										space: f.owner.location.space,
										position: {
											x: 4,
											y: 0,
										},
									},
								},
							});
						if (change === "visibility")
							yield* f.commandFx({
								op: "cheat.setWorldTime",
								payload: {
									time: 0,
								},
							});
						if (change === "navigation")
							yield* f.commandFx({
								op: "studio.showSpace",
								payload: {
									space: f.remote.id,
								},
							});
						const before = yield* f.checkpointFx;
						const result = yield* Effect.exit(accepted);
						if (change === "navigation") {
							expect(Exit.isSuccess(result)).toBe(true);
							expect((yield* f.checkpointFx).state.jobs).toHaveLength(1);
						} else {
							expect(failureFn(result)).toMatchObject({
								code:
									change === "relocation"
										? "stale-reference"
										: "control-unavailable",
							});
							expect(yield* f.checkpointFx).toEqual(before);
						}
					}),
				),
			);
		}
	});
	it("rechecks Run while inside the queued Stop mutation and retains exact tool cancellation", async () => {
		const config = configFn();
		config.items[U.forge].production!.lines[0]!.runWhile = 1001;
		await Effect.runPromise(
			Effect.scoped(
				Effect.gen(function* () {
					const f = yield* fixtureFx(config);
					const started = yield* f.requestFx(f.start());
					if (started.op !== "production.start") throw new Error("Missing Job receipt.");
					const payload = {
						ownerItemId: f.owner.id,
						ownerIdentity: f.ownerIdentity,
						jobId: started.value.jobId,
					};
					const accepted = f.requestFx({
						op: "production.cancelJob",
						payload: {
							...payload,
							origin: f.detail,
						},
					});
					yield* f.commandFx({
						op: "cheat.setWorldTime",
						payload: {
							time: 0,
						},
					});
					const before = yield* f.checkpointFx;
					expect(failureFn(yield* Effect.exit(accepted))).toMatchObject({
						code: "control-unavailable",
					});
					expect(yield* f.checkpointFx).toEqual(before);
					expect(
						yield* f.requestFx({
							op: "production.cancelJob",
							payload: {
								ownerItemId: f.owner.id,
								jobId: started.value.jobId,
								origin: {
									kind: "tool",
								},
							},
						}),
					).toMatchObject({
						value: {
							cancelled: true,
						},
					});
				}),
			),
		);
	});
	it.each([
		"item.activate",
		"cheat.removeItem",
	] as const)("settles an admitted %s against its original Item after navigation", async (op) => {
		const config = configFn();
		config.items[U.forge].trigger = "action";
		config.items[U.forge].production!.lines.splice(1);
		await Effect.runPromise(
			Effect.scoped(
				Effect.gen(function* () {
					const f = yield* fixtureFx(config);
					const operation = {
						op,
						payload: {
							origin: {
								kind: "board" as const,
								boardEpoch: f.execution.readSnapshotFn().boardEpoch,
							},
							item: {
								itemId: f.owner.id,
								...f.ownerIdentity,
							},
						},
					};
					const accepted = f.requestFx(operation);
					yield* f.commandFx({
						op: "studio.showSpace",
						payload: {
							space: f.remote.id,
						},
					});
					expect(yield* accepted).toEqual({
						op,
						value:
							op === "item.activate"
								? "accepted"
								: {
										removed: true,
									},
					});
					const after = yield* f.checkpointFx;
					expect(after.state.currentSpace).toBe(f.remote.id);
					if (op === "item.activate")
						expect(after.state.jobs).toMatchObject([
							{
								ownerItemId: f.owner.id,
								productionUid: U.line,
							},
						]);
					else expect(after.state.items.some(({ id }) => id === f.owner.id)).toBe(false);
					expect(failureFn(yield* Effect.exit(f.requestFx(operation)))).toMatchObject({
						code: "retired-view",
					});
					expect(yield* f.checkpointFx).toEqual(after);
				}),
			),
		);
	});
	it("never substitutes a newer active Job for a retired identity", async () => {
		await Effect.runPromise(
			Effect.scoped(
				Effect.gen(function* () {
					const f = yield* fixtureFx();
					const started = yield* f.requestFx(f.start());
					if (started.op !== "production.start") throw new Error("Missing Job receipt.");
					const jobId = started.value.jobId;
					const status = yield* f.requestFx({
						op: "studio.productionStatus",
						payload: {
							ownerItemId: f.owner.id,
						},
					});
					expect(status).toMatchObject({
						value: {
							value: {
								jobs: [
									{
										jobId,
									},
								],
							},
						},
					});
					const payload = {
						origin: f.detail,
						ownerItemId: f.owner.id,
						ownerIdentity: {
							...f.ownerIdentity,
							itemUid: U.water,
						},
						jobId,
					};
					const before = yield* f.checkpointFx;
					expect(
						yield* f.requestFx({
							op: "production.cancelJob",
							payload: {
								...payload,
								jobId: Number.MAX_SAFE_INTEGER,
							},
						}),
					).toMatchObject({
						value: {
							cancelled: false,
						},
					});
					expect(
						failureFn(
							yield* Effect.exit(
								f.requestFx({
									op: "production.cancelJob",
									payload,
								}),
							),
						),
					).toMatchObject({
						code: "stale-reference",
					});
					expect(yield* f.checkpointFx).toEqual(before);
					yield* f.requestFx({
						op: "production.cancelJob",
						payload: {
							...payload,
							ownerIdentity: f.ownerIdentity,
						},
					});
					const newer = yield* f.requestFx(f.start());
					if (newer.op !== "production.start") throw new Error("Missing successor Job.");
					expect(newer.value.jobId).not.toBe(jobId);
					expect(
						yield* f.requestFx({
							op: "production.cancelJob",
							payload: {
								...payload,
								ownerIdentity: f.ownerIdentity,
							},
						}),
					).toMatchObject({
						value: {
							cancelled: false,
						},
					});
					expect((yield* f.checkpointFx).state.jobs[0]?.id).toBe(newer.value.jobId);
				}),
			),
		);
	});
	it("keeps opt-in diagnostics serializable and pinned without exporting hydrated Items", async () => {
		await Effect.runPromise(
			Effect.scoped(
				Effect.gen(function* () {
					const f = yield* fixtureFx();
					const before = yield* f.checkpointFx;
					const inspectFx = f.requestFx({
						op: "studio.inspectState",
						payload: {
							focus: {
								kind: "item",
								itemId: f.owner.id,
							},
						},
					});
					const initial = yield* inspectFx;
					expect(initial).toMatchObject({
						value: {
							readSequence: before.sequence,
							value: {
								kind: "item",
								value: {
									selectedItem: {
										id: f.owner.id,
										itemUid: U.forge,
									},
									inventoryRootItems: [],
								},
							},
						},
					});
					if (initial.op !== "studio.inspectState" || initial.value.value.kind !== "item")
						throw new Error("Missing Item diagnostic.");
					expect(initial.value.value.value.selectedItem).not.toHaveProperty("item");
					const frame = {
						protocol: 1,
						sessionId: "test",
						kind: "reply",
						requestId: 1,
						settledThroughSequence: before.sequence,
						outcome: {
							kind: "ok",
							result: initial,
						},
					};
					expect(GameWorkerProtocolSchema.safeParse(structuredClone(frame)).success).toBe(
						true,
					);
					yield* f.requestFx(f.start());
					expect(yield* inspectFx).toMatchObject({
						value: {
							value: {
								value: {
									jobs: [
										{
											ownerItemId: f.owner.id,
										},
									],
								},
							},
						},
					});
					expect(initial.value.value.value.jobs).toEqual([]);
					for (const space of [
						Number.MAX_SAFE_INTEGER - 1,
						Number.MAX_SAFE_INTEGER,
					])
						expect(
							yield* f.requestFx({
								op: "board.read",
								payload: {
									space,
								},
							}),
						).toMatchObject({
							value: {
								value: {
									kind: "not-found",
								},
							},
						});
					const world = yield* f.requestFx({
						op: "studio.inspectState",
						payload: {
							focus: {
								kind: "world",
							},
						},
					});
					expect(
						GameWorkerProtocolSchema.safeParse({
							...frame,
							outcome: {
								kind: "ok",
								result: world,
							},
						}).success,
					).toBe(true);
					expect(f.execution.readSnapshotFn().fatal).toBeNull();
				}),
			),
		);
	});
	it("keeps frozen diagnostics readable without reopening mutation admission", async () => {
		await Effect.runPromise(
			Effect.scoped(
				Effect.gen(function* () {
					const f = yield* fixtureFx();
					const before = yield* f.checkpointFx;
					f.execution.freezeFn("presentation", new Error("Frozen diagnostic fixture."));
					const diagnostics: readonly GameWorkerExecution.Operation[] = [
						{
							op: "board.read",
							payload: {},
						},
						{
							op: "studio.instances",
							payload: {
								itemIds: [
									f.owner.id,
								],
							},
						},
						{
							op: "studio.productionStatus",
							payload: {
								ownerItemId: f.owner.id,
							},
						},
						{
							op: "studio.inspectState",
							payload: {
								focus: {
									kind: "world",
								},
							},
						},
					];
					for (const operation of diagnostics)
						expect(yield* f.requestFx(operation)).toMatchObject({
							value: {
								readSequence: before.sequence,
							},
						});
					expect(
						failureFn(
							yield* Effect.exit(
								f.requestFx({
									op: "game.acknowledgeEntry",
									payload: {},
								}),
							),
						),
					).toMatchObject({
						code: "frozen",
					});
					expect(yield* f.checkpointFx).toEqual(before);
				}),
			),
		);
	});
	it("admits explicit simulation only in Manual mode and preserves one atomic commit", async () => {
		await Effect.runPromise(
			Effect.scoped(
				Effect.gen(function* () {
					const f = yield* fixtureFx();
					const before = yield* f.checkpointFx;
					const operation = {
						op: "simulation.advance" as const,
						payload: {
							steps: 10,
						},
					};
					expect(
						failureFn(yield* Effect.exit(f.requestFx(operation, false))),
					).toMatchObject({
						code: "control-unavailable",
					});
					expect(yield* f.checkpointFx).toEqual(before);
					expect(yield* f.requestFx(operation)).toEqual({
						op: "simulation.advance",
						value: {
							steps: 10,
							simulatedMs: 1000,
						},
					});
					expect((yield* f.checkpointFx).sequence).toBe(before.sequence + 1);
				}),
			),
		);
	});
});
