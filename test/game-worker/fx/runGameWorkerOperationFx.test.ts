import type { RuntimeItemSchema } from "~/game-runtime/schema/RuntimeItemSchema";
import { Deferred, Effect } from "effect";
import { describe, expect, it } from "vitest";
import {
	createJobTestConfig,
	JobTestUids as U,
	prepareJobLineFx,
} from "~test/production-job/support/jobTestConfig";
import { startLineFx } from "~test/production-job/support/startLineTestFx";
import { createTestGameSession } from "~test/support/createTestGameSession";
import { spawnItemFx } from "~test/support/spawnItemFx";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import type { GameSession } from "~/game-session/type/GameSession";
import { RuntimeStoreFx } from "~/game-runtime/context/RuntimeStoreFx";
import { modifyRuntimeFx } from "~/game-runtime/fx/modifyRuntimeFx";
import type { modifyRuntimeWithTransitionFx } from "~/game-runtime/fx/modifyRuntimeWithTransitionFx";
import { reviseRuntimeItemFx } from "~/game-runtime/fx/reviseRuntimeItemFx";
import { startFx } from "~/game-start/fx/startFx";
import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { GameWorkerProtocolSchema } from "~/game-worker/schema/GameWorkerProtocolSchema";
import { runGameWorkerOperationFx } from "~/game-worker/fx/runGameWorkerOperationFx";
import { readGameWorkerOriginErrorFn } from "~/game-worker/fn/readGameWorkerOriginErrorFn";

const first = U.line;
const hidden = 104;
const disabled = 105;
type RequestContext = runGameWorkerOperationFx.Context & readGameWorkerOriginErrorFn.Context;
const ownerContextFn = (owner: RuntimeItemSchema.Type) => ({
	ownerItemId: owner.id,
	space: owner.location.space,
	ownerIdentity: {
		itemUid: owner.item.uid,
		location: owner.location,
	},
	context: {
		boardEpoch: 7,
		currentSpace: owner.location.space,
		detailWatchId: 9,
		detailOwnerItemId: owner.id,
		manual: true,
	} satisfies RequestContext,
});
const tool = {
	kind: "tool",
} as const;
const detail = {
	kind: "detail",
	watchId: 9,
} as const;
const base = createJobTestConfig();
const originalLine = base.items[U.forge].production!.lines[0];
if (originalLine === undefined) throw new Error("Missing fixture Line.");
const config = GameConfigSchema.parse({
	...base,
	items: {
		...base.items,
		[U.forge]: {
			...base.items[U.forge],
			trigger: "open",
			production: {
				lines: [
					{
						...originalLine,
						input: [],
						runWhile: undefined,
						uid: U.line,
						runtimeMs: 1000,
						ui: "default",
					},
					{
						...{
							...originalLine,
							input: [],
						},
						uid: 103,
						runWhile: undefined,
						runtimeMs: 1000,
						ui: "default",
					},
					{
						...{
							...originalLine,
							input: [],
						},
						uid: hidden,
						runWhile: undefined,
						runtimeMs: 1000,
						ui: "default",
						visible: 1003,
					},
					{
						...originalLine,
						input: [],
						uid: disabled,
						runWhile: 1003,
						runtimeMs: 1000,
						ui: "default",
					},
				],
			},
		},
	},
});

type OperationCaller = (
	operation: runGameWorkerOperationFx.Operation,
	selectedContext?: RequestContext,
	mutationRequested?: Deferred.Deferred<void>,
) => Promise<runGameWorkerOperationFx.Result>;
const withSessionFn = async (
	runFn: (session: GameSession, requestFn: OperationCaller) => Promise<void>,
	source = config,
	cheats = false,
) => {
	const prepared = prepareGameConfigFn(source);
	const session = await createTestGameSession({
		config: prepared,
		startPaused: true,
		cheatsEnabledFx: Effect.succeed(cheats),
	});
	const requestFn: OperationCaller = (
		operation,
		selectedContext = {
			boardEpoch: 7,
			currentSpace: session
				.getSnapshotFn()
				.spaces.find(({ ownerId, creatingDef }) => ownerId === 0 && creatingDef === U.home)!
				.id,
			detailWatchId: 9,
			detailOwnerItemId:
				session.getSnapshotFn().items.find(({ item }) => item.uid === U.forge)?.id ?? null,
			manual: true,
		},
		mutationRequested,
	) =>
		Effect.runPromise(
			Effect.gen(function* () {
				const originError = readGameWorkerOriginErrorFn({
					operation,
					context: selectedContext,
				});
				if (originError !== null) return yield* Effect.fail(originError);
				return yield* runGameWorkerOperationFx({
					session:
						mutationRequested === undefined
							? session
							: {
									...session,
									runFx: (effect) =>
										session.runFx(
											Effect.gen(function* () {
												const store = yield* RuntimeStoreFx;
												return yield* effect.pipe(
													Effect.provideService(RuntimeStoreFx, {
														...store,
														modifyEffectFx: (updateFx, onCommitFn) =>
															Deferred.succeed(
																mutationRequested,
																undefined,
															).pipe(
																Effect.andThen(
																	store.modifyEffectFx(
																		updateFx,
																		onCommitFn,
																	),
																),
															),
													}),
												);
											}),
										),
								},
					config: prepared,
					operation,
					context: selectedContext,
					onCommitFn: () => true,
				});
			}),
		);
	try {
		await Effect.runPromise(session.runFx(startFx()));
		await runFn(session, requestFn);
	} finally {
		await Effect.runPromise(session.disposeWithoutSaveFx);
	}
};

const behindHeldWriteFn = async (
	session: GameSession,
	updateFx: modifyRuntimeWithTransitionFx.Update<void, never, never>,
	requestFn: (mutationRequested: Deferred.Deferred<void>) => Promise<void>,
) => {
	const entered = Deferred.makeUnsafe<void>();
	const release = Deferred.makeUnsafe<void>();
	const precedingWrite = Effect.runPromise(
		session.runFx(
			modifyRuntimeFx((runtime) =>
				Effect.gen(function* () {
					yield* Deferred.succeed(entered, undefined);
					yield* Deferred.await(release);
					return yield* updateFx(runtime);
				}),
			),
		),
	);
	await Effect.runPromise(Deferred.await(entered));
	const mutationRequested = Deferred.makeUnsafe<void>();
	const request = requestFn(mutationRequested);
	try {
		await Promise.race([
			Effect.runPromise(Deferred.await(mutationRequested)),
			request,
		]);
	} finally {
		Effect.runSync(Deferred.succeed(release, undefined));
		await precedingWrite;
	}
	await request;
};

const spawnOwnerFx = spawnItemFx({
	itemUid: U.forge,
	spaceUid: U.home,
	position: {
		x: 0,
		y: 0,
	},
});
describe("runGameWorkerOperationFx", () => {
	it("rejects retired UI intent, enforces visible controls, and retains tool domain admission", async () => {
		await withSessionFn(async (session, requestFn) => {
			const owner = await Effect.runPromise(session.runFx(spawnOwnerFx));
			const { ownerItemId, ownerIdentity } = ownerContextFn(owner);
			const before = session.getTransitionSnapshotFn();
			await expect(
				requestFn({
					op: "production.start",
					payload: {
						ownerItemId,
						ownerIdentity,
						origin: {
							kind: "board",
							boardEpoch: 6,
						},
						productionUid: first,
					},
				}),
			).rejects.toMatchObject({
				code: "retired-view",
			});
			await expect(
				requestFn({
					op: "production.start",
					payload: {
						ownerItemId: Number.MAX_SAFE_INTEGER,
						ownerIdentity,
						origin: detail,
						productionUid: first,
					},
				}),
			).rejects.toMatchObject({
				code: "retired-view",
			});
			await expect(
				requestFn({
					op: "production.start",
					payload: {
						ownerItemId,
						ownerIdentity,
						origin: detail,
						productionUid: hidden,
					},
				}),
			).rejects.toMatchObject({
				code: "control-unavailable",
			});
			expect(session.getTransitionSnapshotFn()).toBe(before);
			await expect(
				requestFn({
					op: "production.start",
					payload: {
						ownerItemId,
						origin: tool,
						productionUid: disabled,
					},
				}),
			).rejects.toMatchObject({
				code: "admission-rejected",
				domainTag: "LineRunUnavailableError",
			});
			await expect(
				requestFn({
					op: "production.start",
					payload: {
						ownerItemId,
						origin: tool,
						productionUid: hidden,
					},
				}),
			).resolves.toMatchObject({
				op: "production.start",
				value: {
					productionUid: hidden,
				},
			});

			expect(session.getSnapshotFn().jobs).toHaveLength(1);
			expect(session.getFatalErrorFn()).toBeNull();
		});
	});
	it("rechecks the exact queued producer and Line without revoking an admitted Board origin", async () => {
		const source = createJobTestConfig();
		const line = source.items[U.forge].production!.lines[0];
		line.visible = 1001;
		source.start.initialSpaceUids.push(U.remote);
		for (const change of [
			"relocation",
			"visibility",
			"navigation",
		] as const) {
			await withSessionFn(async (session, requestFn) => {
				const owner = await Effect.runPromise(session.runFx(prepareJobLineFx()));
				const { ownerItemId, space, context } = ownerContextFn(owner);
				const remote = readSpaceInstanceIdFn({
					spaces: session.getSnapshotFn().spaces,
					spaceUid: U.remote,
				});
				if (remote === undefined) throw new Error("Expected initialized remote room");
				const entered = Deferred.makeUnsafe<void>();
				const release = Deferred.makeUnsafe<void>();
				const precedingWrite = Effect.runPromise(
					session.runFx(
						modifyRuntimeFx((runtime) =>
							Effect.gen(function* () {
								yield* Deferred.succeed(entered, undefined);
								yield* Deferred.await(release);
								if (change === "navigation")
									return [
										undefined,
										{
											...runtime,
											currentSpace: remote,
										},
									] as const;
								if (change === "visibility")
									return [
										undefined,
										{
											...runtime,
											time: 0,
										},
									] as const;
								const moved = yield* reviseRuntimeItemFx({
									item: {
										...owner,
										location: {
											space,
											position: {
												x: 4,
												y: 0,
											},
										},
									},
								});
								return [
									undefined,
									{
										...runtime,
										items: runtime.items.map((item) =>
											item.id === owner.id ? moved : item,
										),
									},
								] as const;
							}),
						),
					),
				);
				await Effect.runPromise(Deferred.await(entered));
				const payload = {
					origin:
						change === "navigation"
							? ({
									kind: "board",
									boardEpoch: context.boardEpoch,
								} as const)
							: detail,
					ownerItemId,
					ownerIdentity: {
						itemUid: owner.item.uid,
						location: owner.location,
					},
					productionUid: first,
				};
				const before = session.getTransitionSnapshotFn();
				const start = requestFn({
					op: "production.start",
					payload,
				});
				Effect.runSync(Deferred.succeed(release, undefined));
				if (change === "navigation") {
					await Promise.all([
						precedingWrite,
						expect(start).resolves.toMatchObject({
							value: {
								ownerItemId,
							},
						}),
					]);
					const { runtime } = session.getTransitionSnapshotFn();
					expect(runtime.currentSpace).toBe(remote);
					expect(runtime.jobs).toMatchObject([
						{
							ownerItemId,
							productionUid: first,
						},
					]);
					expect(runtime.items.filter(({ item }) => item.uid === U.water)).toHaveLength(
						3,
					);
					return;
				}
				await Promise.all([
					precedingWrite,
					expect(start).rejects.toMatchObject({
						code: change === "relocation" ? "stale-reference" : "control-unavailable",
					}),
				]);
				const after = session.getTransitionSnapshotFn();
				expect(after.sequence).toBe(before.sequence + 1);
				expect(after.runtime.jobs).toEqual([]);
				expect(after.runtime.items.map(({ id }) => id)).toEqual(
					before.runtime.items.map(({ id }) => id),
				);
			}, source);
		}
	});
	it("rechecks Run while inside the queued Stop mutation and retains exact tool cancellation", async () => {
		const source = createJobTestConfig();
		source.items[U.forge].production!.lines[0].runWhile = 1001;
		await withSessionFn(async (session, requestFn) => {
			const owner = await Effect.runPromise(session.runFx(prepareJobLineFx()));
			const { ownerItemId, ownerIdentity, context } = ownerContextFn(owner);
			const { job } = await Effect.runPromise(
				session.runFx(
					startLineFx({
						ownerItemId,
						productionUid: first,
					}),
				),
			);
			const before = session.getTransitionSnapshotFn();
			await behindHeldWriteFn(
				session,
				(runtime) =>
					Effect.succeed([
						undefined,
						{
							...runtime,
							time: 0,
						},
					] as const),
				async (queued) => {
					await expect(
						requestFn(
							{
								op: "production.cancelJob",
								payload: {
									origin: detail,
									ownerItemId,
									ownerIdentity,
									jobId: job.id,
								},
							},
							context,
							queued,
						),
					).rejects.toMatchObject({
						code: "control-unavailable",
					});
				},
			);
			const after = session.getTransitionSnapshotFn();
			expect(after.sequence).toBe(before.sequence + 1);
			expect(after.runtime.jobs).toEqual([
				job,
			]);
			await expect(
				requestFn({
					op: "production.cancelJob",
					payload: {
						origin: tool,
						ownerItemId,
						jobId: job.id,
					},
				}),
			).resolves.toMatchObject({
				value: {
					cancelled: true,
				},
			});
		}, source);
	});
	it.each([
		"item.activate",
		"cheat.removeItem",
	] as const)("settles an admitted %s against its original Item after navigation", async (op) => {
		const source = createJobTestConfig();
		source.items[U.forge].trigger = "action";
		source.start.initialSpaceUids.push(U.remote);
		await withSessionFn(
			async (session, requestFn) => {
				const owner = await Effect.runPromise(session.runFx(prepareJobLineFx()));
				const { ownerItemId, ownerIdentity, context } = ownerContextFn(owner);
				const remote = readSpaceInstanceIdFn({
					spaces: session.getSnapshotFn().spaces,
					spaceUid: U.remote,
				});
				if (remote === undefined) throw new Error("Expected initialized remote room");
				const operation = {
					op,
					payload: {
						origin: {
							kind: "board",
							boardEpoch: context.boardEpoch,
						},
						item: {
							itemId: ownerItemId,
							...ownerIdentity,
						},
					},
				} as const;
				await behindHeldWriteFn(
					session,
					(runtime) =>
						Effect.succeed([
							undefined,
							{
								...runtime,
								currentSpace: remote,
							},
						] as const),
					async (queued) => {
						await expect(requestFn(operation, context, queued)).resolves.toEqual({
							op,
							value:
								op === "item.activate"
									? "accepted"
									: {
											removed: true,
										},
						});
					},
				);
				const { runtime } = session.getTransitionSnapshotFn();
				expect(runtime.currentSpace).toBe(remote);
				if (op === "item.activate") {
					expect(runtime.jobs).toMatchObject([
						{
							ownerItemId,
							productionUid: first,
						},
					]);
					expect(runtime.items.filter(({ item }) => item.uid === U.water)).toHaveLength(
						3,
					);
				} else {
					expect(runtime.items.some(({ id }) => id === ownerItemId)).toBe(false);
				}
				const before = session.getTransitionSnapshotFn();
				await expect(
					requestFn(operation, {
						...context,
						currentSpace: remote,
					}),
				).rejects.toMatchObject({
					code: "retired-view",
				});
				expect(session.getTransitionSnapshotFn()).toBe(before);
			},
			source,
			true,
		);
	});
	it("never substitutes a newer active Job for a retired identity", async () => {
		await withSessionFn(async (session, requestFn) => {
			const owner = await Effect.runPromise(session.runFx(spawnOwnerFx));
			const { ownerItemId, ownerIdentity } = ownerContextFn(owner);
			const started = await requestFn({
				op: "production.start",
				payload: {
					origin: detail,
					ownerItemId,
					ownerIdentity,
					productionUid: first,
				},
			});
			if (started.op !== "production.start") throw new Error("Expected start receipt.");
			const job = session.getSnapshotFn().jobs[0];
			if (job === undefined) throw new Error("Missing active Job.");
			expect(started.value.jobId).toBe(job.id);
			const status = await requestFn({
				op: "studio.productionStatus",
				payload: {
					ownerItemId,
				},
			});
			if (status.op !== "studio.productionStatus") throw new Error("Expected status.");
			expect(status.value.value.jobs[0]).toMatchObject({
				jobId: job.id,
			});
			const retained = session.getTransitionSnapshotFn();
			const staleOwnerIdentity = {
				...ownerIdentity,
				itemUid: U.water,
			};
			await expect(
				requestFn({
					op: "production.cancelJob",
					payload: {
						origin: detail,
						ownerItemId,
						ownerIdentity: staleOwnerIdentity,
						jobId: Number.MAX_SAFE_INTEGER,
					},
				}),
			).resolves.toMatchObject({
				value: {
					cancelled: false,
				},
			});
			await expect(
				requestFn({
					op: "production.cancelJob",
					payload: {
						origin: detail,
						ownerItemId,
						ownerIdentity: staleOwnerIdentity,
						jobId: job.id,
					},
				}),
			).rejects.toMatchObject({
				code: "stale-reference",
			});
			expect(session.getTransitionSnapshotFn()).toBe(retained);
			await expect(
				requestFn({
					op: "production.cancelJob",
					payload: {
						origin: detail,
						ownerItemId,
						ownerIdentity,
						jobId: job.id,
					},
				}),
			).resolves.toMatchObject({
				value: {
					cancelled: true,
				},
			});
			expect(session.getSnapshotFn().jobs).toEqual([]);
		});
	});

	it("keeps opt-in diagnostics serializable and pinned without exporting hydrated Items", async () => {
		await withSessionFn(async (session, requestFn) => {
			const owner = await Effect.runPromise(session.runFx(prepareJobLineFx()));
			const { ownerItemId, space, context } = ownerContextFn(owner);
			const snapshot = session.getTransitionSnapshotFn();
			const result = await requestFn({
				op: "studio.inspectState",
				payload: {
					focus: {
						kind: "item",
						itemId: ownerItemId,
					},
				},
			});
			expect(result).toMatchObject({
				value: {
					readSequence: snapshot.sequence,
					value: {
						kind: "item",
						value: {
							selectedItem: {
								id: ownerItemId,
								itemUid: U.forge,
							},
							inventoryRootItems: [],
						},
					},
				},
			});
			if (result.op !== "studio.inspectState" || result.value.value.kind !== "item")
				throw new Error("Expected Item diagnostic.");
			expect(result.value.value.value.selectedItem).not.toHaveProperty("item");
			expect(result.value.value.value.selectedItem.revision).toEqual(expect.any(Number));
			const frame = {
				protocol: 1,
				sessionId: "test",
				kind: "reply",
				requestId: 1,
				settledThroughSequence: snapshot.sequence,
				outcome: {
					kind: "ok",
					result,
				},
			};
			expect(GameWorkerProtocolSchema.safeParse(structuredClone(frame)).success).toBe(true);
			await Effect.runPromise(
				session.runFx(
					startLineFx({
						ownerItemId,
						productionUid: first,
					}),
				),
			);
			const jobDiagnostic = await requestFn({
				op: "studio.inspectState",
				payload: {
					focus: {
						kind: "item",
						itemId: ownerItemId,
					},
				},
			});
			expect(jobDiagnostic).toMatchObject({
				value: {
					value: {
						kind: "item",
						value: {
							jobs: [
								{
									ownerItemId,
								},
							],
							selectedItem: {
								itemUid: U.forge,
							},
						},
					},
				},
			});
			await expect(
				requestFn({
					op: "board.read",
					payload: {
						space: Number.MAX_SAFE_INTEGER - 1,
					},
				}),
			).resolves.toMatchObject({
				value: {
					value: {
						kind: "not-found",
					},
				},
			});
			await expect(
				requestFn({
					op: "board.read",
					payload: {
						space: Number.MAX_SAFE_INTEGER,
					},
				}),
			).resolves.toMatchObject({
				value: {
					value: {
						kind: "not-found",
					},
				},
			});
			const board = await requestFn({
				op: "board.read",
				payload: {},
			});
			expect(board).toMatchObject({
				value: {
					value: {
						kind: "ready",
						board: {
							boardEpoch: context.boardEpoch,
							space,
						},
					},
				},
			});
			const world = await requestFn({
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
			expect(session.getFatalErrorFn()).toBeNull();
		}, createJobTestConfig());
	});
	it("keeps frozen diagnostics readable without reopening mutation admission", async () => {
		await withSessionFn(async (session, requestFn) => {
			const owner = await Effect.runPromise(session.runFx(spawnOwnerFx));
			const { ownerItemId } = ownerContextFn(owner);
			const committed = session.getTransitionSnapshotFn();
			session.failStopFn("presentation", new Error("Frozen diagnostic fixture."));
			await expect(
				requestFn({
					op: "board.read",
					payload: {},
				}),
			).resolves.toMatchObject({
				value: {
					readSequence: committed.sequence,
					value: {
						kind: "ready",
					},
				},
			});
			await expect(
				requestFn({
					op: "studio.instances",
					payload: {
						itemIds: [
							ownerItemId,
						],
					},
				}),
			).resolves.toMatchObject({
				value: {
					readSequence: committed.sequence,
					value: {
						instances: [
							{
								itemId: ownerItemId,
							},
						],
					},
				},
			});
			await expect(
				requestFn({
					op: "studio.productionStatus",
					payload: {
						ownerItemId,
					},
				}),
			).resolves.toMatchObject({
				value: {
					readSequence: committed.sequence,
					value: {
						ownerItemId,
					},
				},
			});
			await expect(
				requestFn({
					op: "studio.inspectState",
					payload: {
						focus: {
							kind: "world",
						},
					},
				}),
			).resolves.toMatchObject({
				value: {
					readSequence: committed.sequence,
					value: {
						kind: "world",
					},
				},
			});
			await expect(
				requestFn({
					op: "game.acknowledgeEntry",
					payload: {},
				}),
			).rejects.toMatchObject({
				_tag: "GameSessionNotRunningError",
				state: "frozen",
			});
			expect(session.getTransitionSnapshotFn()).toBe(committed);
		});
	});
	it("admits explicit simulation only in Manual mode and preserves one atomic commit", async () => {
		await withSessionFn(async (session, requestFn) => {
			const context: RequestContext = {
				boardEpoch: 7,
				currentSpace: session.getSnapshotFn().currentSpace,
				detailWatchId: null,
				detailOwnerItemId: null,
				manual: true,
			};
			const before = session.getTransitionSnapshotFn();
			await expect(
				requestFn(
					{
						op: "simulation.advance",
						payload: {
							steps: 10,
						},
					},
					{
						...context,
						manual: false,
					},
				),
			).rejects.toMatchObject({
				code: "control-unavailable",
			});
			expect(session.getTransitionSnapshotFn()).toBe(before);
			await expect(
				requestFn({
					op: "simulation.advance",
					payload: {
						steps: 10,
					},
				}),
			).resolves.toEqual({
				op: "simulation.advance",
				value: {
					steps: 10,
					simulatedMs: 1000,
				},
			});
			expect(session.getTransitionSnapshotFn().sequence).toBe(before.sequence + 1);
			expect(session.getTransitionSnapshotFn().simulationElapsedMs).toBe(1000);
		});
	});
});
