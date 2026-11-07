import { scheduleTask } from "@effect/atom-react";
import { Deferred, Effect, Exit, Scope } from "effect";
import * as AtomRegistry from "effect/reactivity/AtomRegistry";
import { isMatching } from "ts-pattern";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { createGameWorkerClientFx } from "~/game-worker/fx/createGameWorkerClientFx";
import { GameWorkerProtocolSchema } from "~/game-worker/schema/GameWorkerProtocolSchema";
import { TileItemActivationAtom } from "~/tile-interaction/atom/TileItemActivationAtom";
import { createGameEngineFixture } from "~test/game-presentation/support/createGameEngineFixture";
import { createGameWorkerTransportFixtureFx } from "~test/game-worker/support/createGameWorkerTransportFixtureFx";
import { createJobTestConfig } from "~test/production-job/support/jobTestConfig";
import { TestRendererLayer } from "~test/support/layer/TestRendererLayer";

beforeAll(() => Effect.runSync(RendererRuntime.installFx(TestRendererLayer)));
afterAll(() => RendererRuntime.dispose());

it("settles admitted Board activations after Atom unmount without cancellation or delayed Open", async () => {
	const base = createJobTestConfig();
	const config = GameConfigSchema.parse({
		...base,
		items: {
			...base.items,
			forge: {
				...base.items.forge,
				trigger: "default-production",
				production: {
					...base.items.forge.production,
					defaultLineUid: base.items.forge.production?.lines[0]?.uid,
					lines: base.items.forge.production!.lines.map((line) => ({
						...line,
						input: [],
					})),
				},
			},
		},
	});
	const scope = Effect.runSync(Scope.make());
	const saving = Deferred.makeUnsafe<void>();
	const release = Deferred.makeUnsafe<void>();
	const registry = AtomRegistry.make({
		scheduleTask,
	});
	let closeBoardFn: (() => void) | undefined;
	try {
		const transport = await Effect.runPromise(
			createGameWorkerTransportFixtureFx().pipe(Scope.provide(scope)),
		);
		const client = await Effect.runPromise(
			createGameWorkerClientFx({
				sessionId: crypto.randomUUID(),
				open: {
					contentKey: "accepted-board-activation",
					config,
					initial: {
						kind: "new",
						simpleMode: false,
					},
					simulation: {
						mode: "manual",
						speedUpMultiplier: 25,
						enableCheats: true,
					},
					persistence: {
						kind: "host",
						autosaveIntervalMs: 300_000,
					},
				},
				createWorkerFn: transport.createWorkerFn,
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
		await client.requestFn({
			op: "session.activate",
			payload: {},
		});
		closeBoardFn = client.observeBoardFn();
		const producer = await client.requestFn({
			op: "cheat.spawnItem",
			payload: {
				itemUid: "forge",
			},
		});
		const reference = await client.requestFn({
			op: "cheat.spawnItem",
			payload: {
				itemUid: "water",
			},
		});
		await client.requestFn({
			op: "cheat.spawnItem",
			payload: {
				itemUid: "tool",
			},
		});
		const game = {
			...createGameEngineFixture(prepareGameConfigFn(config)).game,
			...client,
		};
		const atom = TileItemActivationAtom(game);
		registry.mount(atom);
		const worker = transport.workers[0];
		if (worker === undefined) throw new Error("Missing test Worker transport.");
		const requestsFn = () =>
			worker.toWorker.map((message) => GameWorkerProtocolSchema.parse(message));
		const isActivationRequest = isMatching({
			kind: "request",
			operation: {
				op: "item.activate",
			},
		});
		const savingReceipt = client.requestFn({
			op: "save.flush",
			payload: {},
		});
		await Effect.runPromise(Deferred.await(saving));
		const opened = vi.fn();
		for (const { itemId, itemUid, location } of [
			producer,
			reference,
		]) {
			registry.set(atom, {
				item: {
					itemId,
					itemUid,
					location,
				},
				onOpenFx: Effect.sync(opened),
			});
		}
		await vi.waitFor(() => expect(requestsFn().filter(isActivationRequest)).toHaveLength(2));
		// A control reply on the same port establishes admission while the save blocks ordinary execution.
		await client.requestFn({
			op: "session.activate",
			payload: {},
		});
		const activationIds = new Set(
			requestsFn().flatMap((message) =>
				isActivationRequest(message)
					? [
							message.requestId,
						]
					: [],
			),
		);
		const readActivationReplyFn = (message: GameWorkerProtocolSchema.Type) =>
			isMatching(
				{
					kind: "reply",
				},
				message,
			) && activationIds.has(message.requestId)
				? message
				: undefined;
		registry.dispose();
		Effect.runSync(Deferred.succeed(release, undefined));
		await savingReceipt;
		await vi.waitFor(() =>
			expect(
				worker.toHost.filter((message) => readActivationReplyFn(message) !== undefined),
			).toHaveLength(2),
		);
		const results = worker.toHost.flatMap((message) => {
			const reply = readActivationReplyFn(message);
			return reply === undefined
				? []
				: [
						reply.outcome,
					];
		});
		expect(results).toEqual([
			{
				kind: "ok",
				result: {
					op: "item.activate",
					value: "accepted",
				},
			},
			{
				kind: "ok",
				result: {
					op: "item.activate",
					value: "open-detail",
				},
			},
		]);
		expect(
			requestsFn().some(
				(message) =>
					isMatching(
						{
							kind: "request",
							operation: {
								op: "request.cancel",
							},
						},
						message,
					) && activationIds.has(message.operation.payload.targetRequestId),
			),
		).toBe(false);
		const watch = client.observeDetailFn({
			kind: "instance",
			itemId: producer.itemId,
		});
		try {
			expect((await watch.ready).lines[0]?.work.jobId).toBeDefined();
		} finally {
			watch.closeFn();
		}
		expect(opened).not.toHaveBeenCalled();
		expect(client.getFatalErrorFn()).toBeNull();
	} finally {
		Effect.runSync(Deferred.succeed(release, undefined));
		registry.dispose();
		closeBoardFn?.();
		await Effect.runPromise(Scope.close(scope, Exit.void));
	}
});
