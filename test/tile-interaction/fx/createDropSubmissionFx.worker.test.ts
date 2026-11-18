import { compileGameConfigFn } from "~/game-config/fn/compileGameConfigFn";
import { Deferred, Effect, Exit, Scope } from "effect";
import { afterEach, expect, it, vi } from "vitest";
import { createJobTestConfig, JobTestUids } from "~test/production-job/support/jobTestConfig";
import { createGameWorkerTransportFixtureFx } from "~test/game-worker/support/createGameWorkerTransportFixtureFx";
import {
	item as templateItem,
	flushMicrotasks,
	mountController,
	pointer,
} from "./MainDragController.test/fixture";
import { GameWorkerLimits } from "~/game-worker/constant/GameWorkerLimits";
import { createGameWorkerClientFx } from "~/game-worker/fx/createGameWorkerClientFx";
import { GameWorkerProtocolSchema } from "~/game-worker/schema/GameWorkerProtocolSchema";

afterEach(() => vi.unstubAllGlobals());

it.each([
	false,
	true,
])(
	"releases a quota-rejected interaction after pointer release, including retired presentation=%s, without cancelling a successor",
	async (retirePresentation) => {
		const scope = Effect.runSync(Scope.make());
		const entered = Deferred.makeUnsafe<void>();
		const release = Deferred.makeUnsafe<void>();
		let first: ReturnType<typeof mountController> | undefined;
		let next: ReturnType<typeof mountController> | undefined;
		let pressure: Promise<PromiseSettledResult<unknown>[]> | undefined;
		try {
			const transport = await Effect.runPromise(
				createGameWorkerTransportFixtureFx().pipe(Scope.provide(scope)),
			);
			vi.stubGlobal("Worker", transport.Worker);
			const client = await Effect.runPromise(
				createGameWorkerClientFx({
					sessionId: crypto.randomUUID(),
					open: {
						config: compileGameConfigFn(createJobTestConfig()),
						initial: {
							kind: "new",
						},
						preferences: {
							simpleMode: false,
							cheats: true,
						},
						simulation: {
							mode: "manual",
							speedUpMultiplier: 25,
						},
						persistence: {
							kind: "host",
							autosaveIntervalMs: 300_000,
						},
					},
					saveFn: async (request) => {
						Deferred.doneUnsafe(entered, Effect.void);
						await Effect.runPromise(Deferred.await(release));
						return {
							writeId: "held-save",
							slot: request.slot,
							savedAtUnixMs: 0,
						};
					},
				}).pipe(Scope.provide(scope)),
			);
			await client.requestFn({
				op: "session.activate",
				payload: {},
			});
			client.observeBoardFn();
			await vi.waitFor(() => expect(client.getViewFn().view.board).not.toBeNull());
			const source = await client.requestFn({
				op: "cheat.spawnItem",
				payload: {
					itemUid: JobTestUids.water,
					origin: {
						space: client.getStatusFn().currentSpace,
						position: {
							x: 0,
							y: 0,
						},
					},
				},
			});
			const item = {
				...templateItem,
				id: source.itemId,
				itemUid: source.itemUid,
				location: source.location,
			};
			const readSourceFn = async () => {
				const snapshot = await client.requestFn({
					op: "studio.inspectState",
					payload: {
						focus: {
							kind: "item",
							itemId: source.itemId,
						},
					},
				});
				if (snapshot.value.kind !== "item") throw new Error("Missing canonical source.");
				return snapshot.value.value.selectedItem;
			};
			first = mountController({
				client,
				item,
			});
			first.actorEvents.emit("pointerdown", pointer(10, 20));
			first.stage.emit("globalpointermove", pointer(30, 20));
			first.flushFrame();
			await vi.waitFor(() =>
				expect(client.getViewFn().view.interaction?.state).toBe("active"),
			);
			const originalId = client.getViewFn().view.interaction?.interactionId;
			if (originalId === undefined) throw new Error("Missing original interaction.");
			const originalHold = (await readSourceFn()).itemHoldId;
			expect(originalHold).toEqual(expect.any(Number));
			const saving = client.requestFn({
				op: "save.flush",
				payload: {},
			});
			await Effect.runPromise(Deferred.await(entered));
			pressure = Promise.allSettled([
				saving,
				...Array.from(
					{
						length: GameWorkerLimits.maxPendingRequests - 1,
					},
					() =>
						client.requestFn({
							op: "game.acknowledgeEntry",
							payload: {},
						}),
				),
			]);
			const worker = transport.workers[0];
			if (worker === undefined) throw new Error("Missing real transport.");
			first.stage.emit("pointerup", pointer(45, 20));
			if (retirePresentation) Effect.runSync(first.dropSubmission.closeFx);
			await flushMicrotasks();
			expect(
				worker.toWorker
					.map((message) => GameWorkerProtocolSchema.parse(message))
					.some(
						(message) =>
							message.kind === "request" &&
							message.operation.op === "interaction.execute",
					),
			).toBe(false);
			await vi.waitFor(() => expect(client.getViewFn().view.interaction).toBeNull());
			Deferred.doneUnsafe(release, Effect.void);
			expect((await pressure).every((result) => result.status === "fulfilled")).toBe(true);
			expect((await readSourceFn()).itemHoldId).toBeUndefined();
			expect(first.reportCriticalFailureFn).not.toHaveBeenCalled();
			next = mountController({
				client,
				item,
			});
			next.actorEvents.emit("pointerdown", pointer(10, 20));
			next.stage.emit("globalpointermove", pointer(30, 20));
			next.flushFrame();
			await vi.waitFor(() => {
				expect(client.getViewFn().view.interaction).toMatchObject({
					state: "active",
				});
				expect(client.getViewFn().view.interaction?.interactionId).not.toBe(originalId);
			});
			const successorId = client.getViewFn().view.interaction?.interactionId;
			if (successorId === undefined) throw new Error("Missing successor interaction.");
			Effect.runSync(
				first.dropSubmission.submitFx({
					actor: first.actor,
					interactionId: originalId,
					commandTarget: {
						kind: "slot",
						location: {
							...source.location,
							position: {
								x: 1,
								y: 0,
							},
						},
						occupant: null,
					},
					onReturnSettledFn: first.onReturnSettledFn,
					sourceItem: item,
				}),
			);
			await vi.waitFor(() => {
				const cancelled = worker.toWorker
					.map((message) => GameWorkerProtocolSchema.parse(message))
					.filter(
						(message) =>
							message.kind === "request" &&
							message.operation.op === "interaction.cancel",
					);
				expect(cancelled.length).toBeGreaterThanOrEqual(2);
			});
			expect(client.getViewFn().view.interaction).toMatchObject({
				interactionId: successorId,
				state: "active",
			});
			const heldAgain = await readSourceFn();
			expect(heldAgain.itemHoldId).toEqual(expect.any(Number));
			expect(heldAgain.itemHoldId).not.toBe(originalHold);
			next.stage.emit("pointerup", pointer(45, 20));
			await vi.waitFor(() => expect(client.getViewFn().view.interaction).toBeNull());
			const moved = await readSourceFn();
			expect(moved.location).toEqual({
				...source.location,
				position: {
					x: 1,
					y: 0,
				},
			});
			expect(moved.itemHoldId).toBeUndefined();
			expect(next.reportCriticalFailureFn).not.toHaveBeenCalled();
		} finally {
			Deferred.doneUnsafe(release, Effect.void);
			await pressure;
			if (first !== undefined) Effect.runSync(first.controller.closeFx);
			if (next !== undefined) Effect.runSync(next.controller.closeFx);
			await Effect.runPromise(Scope.close(scope, Exit.void));
		}
	},
);
