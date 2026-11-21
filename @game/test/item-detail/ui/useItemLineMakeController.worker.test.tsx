// long-file: 254 lines; one Make settlement scenario on useItemLineMakeController over a real Worker client and transport fixture; the bulk is Worker setup and retirement steps.
import { compileGameConfigFn } from "~/game-config/fn/compileGameConfigFn";
import { JobTestUids } from "~test/production-job/support/jobTestConfig";
// @vitest-environment jsdom

import { RegistryContext, scheduleTask } from "@effect/atom-react";
import { Deferred, Effect, Exit, Scope } from "effect";
import * as AtomRegistry from "effect/reactivity/AtomRegistry";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it, vi } from "vitest";
import { createGameWorkerTransportFixtureFx } from "~test/game-worker/support/createGameWorkerTransportFixtureFx";
import { createTickFailureTestConfig } from "~test/game-tick/support/createTickFailureTestConfig";
import { createGameWorkerClientFx } from "~/game-worker/fx/createGameWorkerClientFx";
import { GameWorkerProtocolSchema } from "~/game-worker/schema/GameWorkerProtocolSchema";
import type { GameWorkerClient } from "~/game-worker/type/GameWorkerClient";
import { ItemDetailIntentContext } from "~/item-detail/context/ItemDetailIntentContext";
import { useItemLineMakeController } from "~/item-detail/ui/useItemLineMakeController";

afterEach(() => vi.unstubAllGlobals());

Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);
const state = vi.hoisted(() => {
	let client: GameWorkerClient | undefined;
	return {
		client,
	};
});
vi.mock("~/game-presentation/ui/useGameEngine", () => ({
	useGameEngine: () => {
		if (state.client === undefined) throw new Error("Missing test Worker client.");
		return state.client;
	},
}));

it("settles accepted Make after its Atom and Detail watch retire without cancelling the queued intent", async () => {
	const scope = Effect.runSync(Scope.make());
	const saving = Deferred.makeUnsafe<void>();
	const release = Deferred.makeUnsafe<void>();
	const registry = AtomRegistry.make({
		scheduleTask,
	});
	const root = createRoot(document.createElement("div"));
	let watch: GameWorkerClient.DetailWatch | undefined;
	try {
		const transport = await Effect.runPromise(
			createGameWorkerTransportFixtureFx().pipe(Scope.provide(scope)),
		);
		vi.stubGlobal("Worker", transport.Worker);
		const client = await Effect.runPromise(
			createGameWorkerClientFx({
				sessionId: crypto.randomUUID(),
				open: {
					config: compileGameConfigFn(createTickFailureTestConfig()),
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
					Effect.runSync(Deferred.succeed(saving, undefined));
					await Effect.runPromise(Deferred.await(release));
					return {
						writeId: "held-save",
						slot: request.slot,
						savedAtUnixMs: 0,
					};
				},
			}).pipe(Scope.provide(scope)),
		);
		state.client = client;
		await client.requestFn({
			op: "session.activate",
			payload: {},
		});
		const owner = await client.requestFn({
			op: "cheat.spawnItem",
			payload: {
				itemUid: JobTestUids.forge,
			},
		});
		watch = client.observeDetailFn({
			kind: "instance",
			itemId: owner.itemId,
		});
		const watchId = watch.watchId;
		const detail = await watch.ready;
		if (detail.target.kind !== "live") throw new Error("Missing live Detail owner.");
		const ownerTarget = detail.target;
		const line = detail.lines[0];
		if (line === undefined || !line.playReady) throw new Error("Expected a ready producer.");
		const worker = transport.workers[0];
		if (worker === undefined) throw new Error("Missing test Worker transport.");
		const requestsFn = () =>
			worker.toWorker.map((message) => GameWorkerProtocolSchema.parse(message));
		let output: useItemLineMakeController.Output | undefined;
		const readOutputFn = () => {
			if (output === undefined) throw new Error("Missing Make controller.");
			return output;
		};
		const Probe = () => {
			output = useItemLineMakeController({
				ownerItemId: owner.itemId,
				productionUid: line.productionUid,
				disabled: false,
			});
			return null;
		};
		await act(async () =>
			root.render(
				<RegistryContext.Provider value={registry}>
					<ItemDetailIntentContext.Provider
						value={{
							origin: {
								kind: "detail",
								watchId,
							},
							owner: ownerTarget,
							canSubmitFn: () => true,
						}}
					>
						<Probe />
					</ItemDetailIntentContext.Provider>
				</RegistryContext.Provider>,
			),
		);
		const savingReceipt = client.requestFn({
			op: "save.flush",
			payload: {},
		});
		await Effect.runPromise(Deferred.await(saving));
		await act(async () => readOutputFn().makeFn());
		const accepted = requestsFn().find(
			(message) => message.kind === "request" && message.operation.op === "production.start",
		);
		if (accepted?.kind !== "request") throw new Error("Make did not reach the Worker queue.");
		const retainedMakeFn = readOutputFn().makeFn;
		await act(async () => {
			root.render(null);
		});
		registry.dispose();
		watch.closeFn();
		await act(async () => retainedMakeFn());
		expect(
			requestsFn().filter(
				(message) =>
					message.kind === "request" && message.operation.op === "production.start",
			),
		).toHaveLength(1);
		await vi.waitFor(() =>
			expect(
				requestsFn().some(
					(message) =>
						message.kind === "request" &&
						message.requestId > accepted.requestId &&
						message.operation.op === "view.set" &&
						message.operation.payload.detail === null,
				),
			).toBe(true),
		);
		const closedView = requestsFn().find(
			(message) =>
				message.kind === "request" &&
				message.requestId > accepted.requestId &&
				message.operation.op === "view.set" &&
				message.operation.payload.detail === null,
		);
		if (closedView?.kind !== "request") throw new Error("Missing retired Detail subscription.");
		await vi.waitFor(() =>
			expect(
				worker.toHost.find(
					(message) =>
						message.kind === "reply" && message.requestId === closedView.requestId,
				),
			).toMatchObject({
				outcome: {
					kind: "ok",
					result: {
						op: "view.set",
					},
				},
			}),
		);
		await expect(
			client.requestFn({
				op: "production.start",
				payload: {
					origin: {
						kind: "detail",
						watchId,
					},
					ownerItemId: owner.itemId,
					ownerIdentity: {
						itemUid: ownerTarget.itemUid,
						location: ownerTarget.location,
					},
					productionUid: line.productionUid,
				},
			}),
		).rejects.toMatchObject({
			code: "retired-view",
		});
		Effect.runSync(Deferred.succeed(release, undefined));
		await savingReceipt;
		await vi.waitFor(() =>
			expect(
				worker.toHost.find(
					(message) =>
						message.kind === "reply" && message.requestId === accepted.requestId,
				),
			).toMatchObject({
				outcome: {
					kind: "ok",
					result: {
						op: "production.start",
					},
				},
			}),
		);
		expect(
			requestsFn().some(
				(message) =>
					message.kind === "request" && message.operation.op === "request.cancel",
			),
		).toBe(false);
		watch = client.observeDetailFn({
			kind: "instance",
			itemId: owner.itemId,
		});
		const settled = await watch.ready;
		expect(
			settled.lines.find((candidate) => candidate.productionUid === line.productionUid)?.work
				.jobId,
		).toBeDefined();
	} finally {
		Effect.runSync(Deferred.succeed(release, undefined));
		await act(async () => root.unmount());
		registry.dispose();
		watch?.closeFn();
		await Effect.runPromise(Scope.close(scope, Exit.void));
		state.client = undefined;
	}
});
