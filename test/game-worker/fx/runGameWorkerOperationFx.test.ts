import { Effect } from "effect";
import { describe, expect, it } from "vitest";
import { createJobTestConfig, prepareJobLineFx } from "~test/production-job/support/jobTestConfig";
import { startLineFx } from "~test/production-job/support/startLineTestFx";
import { createTestGameSession } from "~test/support/createTestGameSession";
import { spawnItemFx } from "~test/support/spawnItemFx";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import type { GameSession } from "~/game-session/type/GameSession";
import { startFx } from "~/game-start/fx/startFx";
import { readItemLineUseUidFn } from "~/item-definition/fn/readItemLineUseUidFn";
import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { GameWorkerProtocolSchema } from "~/game-worker/schema/GameWorkerProtocolSchema";
import { runGameWorkerOperationFx } from "~/game-worker/fx/runGameWorkerOperationFx";
import { readGameWorkerOriginErrorFn } from "~/game-worker/fn/readGameWorkerOriginErrorFn";

const ownerItemId = "runtime:forge";
const space = readSpaceInstanceIdFn({
	spaceUid: "home",
});
const executionFn = (uid: string) =>
	readItemLineUseUidFn({
		type: "production",
		uid,
	});
const first = executionFn("line:forge:run");
const second = executionFn("production:second");
const hidden = executionFn("production:hidden");
const disabled = executionFn("production:disabled");
type RequestContext = runGameWorkerOperationFx.Context & readGameWorkerOriginErrorFn.Context;
const context: RequestContext = {
	boardEpoch: 7,
	currentSpace: readSpaceInstanceIdFn({
		spaceUid: "home",
	}),
	detailWatchId: 9,
	detailOwnerItemId: ownerItemId,
	manual: true,
};
const tool = {
	kind: "tool",
} as const;
const detail = {
	kind: "detail",
	watchId: 9,
} as const;
const base = createJobTestConfig(8);
const originalLine = base.items.forge.production!.lines[0].line;
if (originalLine === undefined) throw new Error("Missing fixture Line.");
const config = GameConfigSchema.parse({
	...base,
	items: {
		...base.items,
		forge: {
			...base.items.forge,
			trigger: "default-production",
			production: {
				maxQueueSize: 8,
				lines: [
					{
						uid: "line:forge:run",
						line: {
							...originalLine,
							input: [],
						},
						runtimeMs: 1000,
						default: true,
						ui: "default",
					},
					{
						uid: "production:second",
						line: {
							...{
								...originalLine,
								input: [],
							},
							uid: originalLine.uid + ":production:" + "production:second",
						},
						runtimeMs: 1000,
						default: false,
						ui: "default",
					},
					{
						uid: "production:hidden",
						line: {
							...{
								...originalLine,
								input: [],
							},
							uid: originalLine.uid + ":production:" + "production:hidden",
						},
						runtimeMs: 1000,
						default: false,
						ui: "default",
						visible: "condition:nighttime",
					},
					{
						uid: "production:disabled",
						line: {
							...originalLine,
							uid: "line:disabled",
							input: [],
						},
						available: "condition:nighttime",
						runtimeMs: 1000,
						default: false,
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
) => Promise<runGameWorkerOperationFx.Result>;
const withSessionFn = async (
	runFn: (session: GameSession, requestFn: OperationCaller) => Promise<void>,
	source = config,
) => {
	const prepared = prepareGameConfigFn(source);
	const session = await createTestGameSession({
		config: prepared,
		startPaused: true,
	});
	const requestFn: OperationCaller = (operation, selectedContext = context) =>
		Effect.runPromise(
			Effect.gen(function* () {
				const originError = readGameWorkerOriginErrorFn({
					operation,
					context: selectedContext,
				});
				if (originError !== null) return yield* Effect.fail(originError);
				return yield* runGameWorkerOperationFx({
					session,
					config: prepared,
					operation,
					context: selectedContext,
				});
			}),
		);
	try {
		await session.runFn(startFx());
		await runFn(session, requestFn);
	} finally {
		await Effect.runPromise(session.disposeWithoutSaveFx);
	}
};

const spawnOwnerFx = spawnItemFx({
	id: ownerItemId,
	itemUid: "forge",
	location: {
		scope: "board",
		space,
		position: {
			x: 0,
			y: 0,
		},
	},
});
describe("runGameWorkerOperationFx", () => {
	it("rejects retired UI intent, enforces visible controls, and retains tool domain admission", async () => {
		await withSessionFn(async (session, requestFn) => {
			await session.runFn(spawnOwnerFx);
			const before = session.getTransitionSnapshotFn();
			await expect(
				requestFn({
					op: "production.enqueue",
					payload: {
						ownerItemId,
						origin: {
							kind: "board",
							boardEpoch: 6,
						},
						selection: {
							kind: "default",
						},
					},
				}),
			).rejects.toMatchObject({
				code: "retired-view",
			});
			await expect(
				requestFn({
					op: "production.enqueue",
					payload: {
						ownerItemId: "another-owner",
						origin: detail,
						selection: {
							kind: "execution",
							executionUid: first,
						},
					},
				}),
			).rejects.toMatchObject({
				code: "retired-view",
			});
			await expect(
				requestFn({
					op: "production.enqueue",
					payload: {
						ownerItemId,
						origin: detail,
						selection: {
							kind: "execution",
							executionUid: hidden,
						},
					},
				}),
			).rejects.toMatchObject({
				code: "control-unavailable",
			});
			expect(session.getTransitionSnapshotFn()).toBe(before);
			await expect(
				requestFn({
					op: "production.enqueue",
					payload: {
						ownerItemId,
						origin: tool,
						selection: {
							kind: "execution",
							executionUid: hidden,
						},
					},
				}),
			).resolves.toMatchObject({
				op: "production.enqueue",
				value: {
					executionUid: hidden,
				},
			});
			await expect(
				requestFn({
					op: "production.enqueue",
					payload: {
						ownerItemId,
						origin: tool,
						selection: {
							kind: "execution",
							executionUid: disabled,
						},
					},
				}),
			).rejects.toMatchObject({
				code: "admission-rejected",
				domainTag: "LineRunUnavailableError",
			});
			await expect(
				requestFn({
					op: "input.autofill",
					payload: {
						ownerItemId,
						origin: tool,
						executionUid: first,
						inputIndex: 999,
					},
				}),
			).rejects.toMatchObject({
				code: "control-unavailable",
				inputIndex: 999,
			});
			expect(session.getSnapshotFn().jobQueue).toHaveLength(1);
			expect(session.getFatalErrorFn()).toBeNull();
		});
	});
	it("maps Production identity and clears only the specifically selected Default", async () => {
		await withSessionFn(async (session, requestFn) => {
			await session.runFn(spawnOwnerFx);
			await expect(
				requestFn({
					op: "production.setDefault",
					payload: {
						origin: detail,
						ownerItemId,
						executionUid: second,
						selected: true,
					},
				}),
			).resolves.toMatchObject({
				value: {
					selectedExecutionUid: second,
				},
			});
			const selected = session.getTransitionSnapshotFn();
			await expect(
				requestFn({
					op: "production.setDefault",
					payload: {
						origin: detail,
						ownerItemId,
						executionUid: first,
						selected: false,
					},
				}),
			).resolves.toMatchObject({
				value: {
					selectedExecutionUid: second,
				},
			});
			expect(session.getTransitionSnapshotFn()).toBe(selected);
			expect(session.getSnapshotFn().defaultProductionByOwnerItemId[ownerItemId]).toBe(
				"production:second",
			);
			await expect(
				requestFn({
					op: "production.setDefault",
					payload: {
						origin: detail,
						ownerItemId,
						executionUid: second,
						selected: false,
					},
				}),
			).resolves.toMatchObject({
				value: {
					selectedExecutionUid: null,
				},
			});
		});
	});
	it("never substitutes a newer pending request or active Job for a retired identity", async () => {
		await withSessionFn(async (session, requestFn) => {
			await session.runFn(spawnOwnerFx);
			for (const executionUid of [
				first,
				second,
			])
				await requestFn({
					op: "production.enqueue",
					payload: {
						origin: detail,
						ownerItemId,
						selection: {
							kind: "execution",
							executionUid,
						},
					},
				});
			const request = session.getSnapshotFn().jobQueue[0];
			if (request === undefined) throw new Error("Missing queued fixture request.");
			const status = await requestFn({
				op: "studio.productionStatus",
				payload: {
					ownerItemId,
				},
			});
			if (status.op !== "studio.productionStatus")
				throw new Error("Expected Production status.");
			expect(status.value.value.requests[0]).toMatchObject({
				queueRequestId: request.id,
			});
			expect(status.value.value.requests[0]).not.toHaveProperty("requestId");
			await expect(
				requestFn({
					op: "production.clearQueue",
					payload: {
						origin: detail,
						ownerItemId,
					},
				}),
			).rejects.toMatchObject({
				code: "control-unavailable",
			});
			expect(session.getSnapshotFn().jobQueue).toHaveLength(2);
			await expect(
				requestFn({
					op: "production.removeQueuedRequest",
					payload: {
						origin: detail,
						ownerItemId,
						queueRequestId: request.id,
					},
				}),
			).resolves.toMatchObject({
				value: {
					removed: true,
				},
			});
			const retained = session.getTransitionSnapshotFn();
			await expect(
				requestFn({
					op: "production.removeQueuedRequest",
					payload: {
						origin: detail,
						ownerItemId,
						queueRequestId: request.id,
					},
				}),
			).resolves.toMatchObject({
				value: {
					removed: false,
				},
			});
			expect(session.getTransitionSnapshotFn()).toBe(retained);
			await requestFn({
				op: "simulation.advance",
				payload: {
					steps: 1,
				},
			});
			const job = session.getSnapshotFn().jobs[0];
			if (job === undefined) throw new Error("Missing active fixture Job.");
			await expect(
				requestFn({
					op: "production.cancelJob",
					payload: {
						origin: detail,
						ownerItemId,
						jobId: "retired-job",
					},
				}),
			).resolves.toMatchObject({
				value: {
					cancelled: false,
				},
			});
			expect(session.getSnapshotFn().jobs[0]?.id).toBe(job.id);
			await expect(
				requestFn({
					op: "production.cancelJob",
					payload: {
						origin: detail,
						ownerItemId,
						jobId: job.id,
					},
				}),
			).resolves.toMatchObject({
				value: {
					cancelled: true,
				},
			});
			expect(session.getSnapshotFn().jobs).toEqual([]);
			for (const executionUid of [
				first,
				second,
			])
				await requestFn({
					op: "production.enqueue",
					payload: {
						origin: tool,
						ownerItemId,
						selection: {
							kind: "execution",
							executionUid,
						},
					},
				});
			const queuedIds = session.getSnapshotFn().jobQueue.map(({ id }) => id);
			expect(
				await requestFn({
					op: "production.clearQueue",
					payload: {
						origin: tool,
						ownerItemId,
					},
				}),
			).toMatchObject({
				value: {
					removedQueueRequestIds: queuedIds,
				},
			});
			expect(session.getSnapshotFn().jobQueue).toEqual([]);
		});
	});
	it("keeps opt-in diagnostics serializable and pinned without exporting hydrated Items", async () => {
		await withSessionFn(async (session, requestFn) => {
			await session.runFn(prepareJobLineFx());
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
								itemUid: "forge",
							},
							inputItems: expect.any(Array),
						},
					},
				},
			});
			if (result.op !== "studio.inspectState" || result.value.value.kind !== "item")
				throw new Error("Expected Item diagnostic.");
			expect(result.value.value.value.inputItems).toHaveLength(4);
			for (const item of [
				result.value.value.value.selectedItem,
				...result.value.value.value.inputItems,
			]) {
				expect(item).not.toHaveProperty("item");
				expect(item.revision).toEqual(expect.any(String));
			}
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
			await session.runFn(
				startLineFx({
					ownerItemId,
					executionUid: first,
				}),
			);
			const jobItem = session
				.getSnapshotFn()
				.items.find((item) => item.location.scope === "job");
			if (jobItem === undefined) throw new Error("Missing job-owned fixture Item.");
			const jobDiagnostic = await requestFn({
				op: "studio.inspectState",
				payload: {
					focus: {
						kind: "item",
						itemId: jobItem.id,
					},
				},
			});
			expect(jobDiagnostic).toMatchObject({
				value: {
					value: {
						kind: "item",
						value: {
							containingJob: {
								ownerItemId,
							},
							selectedItem: {
								itemUid: "water",
							},
						},
					},
				},
			});
			await expect(
				requestFn({
					op: "board.read",
					payload: {
						space: readSpaceInstanceIdFn({
							spaceUid: "remote",
						}),
					},
				}),
			).resolves.toMatchObject({
				value: {
					value: {
						kind: "not-initialized",
					},
				},
			});
			await expect(
				requestFn({
					op: "board.read",
					payload: {
						space: "missing",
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
						claims: expect.any(Array),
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
			await session.runFn(spawnOwnerFx);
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
					op: "game.setSimpleMode",
					payload: {
						enabled: true,
					},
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
