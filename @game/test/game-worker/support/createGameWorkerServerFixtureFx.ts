import { Clock, Effect, Exit, Scope } from "effect";
import { createJobTestConfig } from "~test/production-job/support/jobTestConfig";
import { createGameWorkerServerFx } from "~/game-worker/fx/createGameWorkerServerFx";
import { createTestEngineExecutionFx } from "~test/engine-worker/support/createTestEngineExecutionFx";
import { GameWorkerProtocolSchema } from "~/game-worker/schema/GameWorkerProtocolSchema";
import { compileGameConfigFn } from "~/game-config/fn/compileGameConfigFn";

type Message = GameWorkerProtocolSchema.Type;
type Reply = Extract<
	Message,
	{
		kind: "reply";
	}
>;
export const createGameWorkerServerFixtureFx = Effect.fnUntraced(function* ({
	autoAck = true,
	autoSave = true,
}: {
	autoAck?: boolean;
	autoSave?: boolean;
} = {}) {
	const scope = yield* Scope.make();
	const clock = yield* Clock.Clock;
	const messages: Message[] = [];
	const sentAt: number[] = [];
	const listeners = new Set<(message: Message) => void>();
	let server: Effect.Success<ReturnType<typeof createGameWorkerServerFx>> | undefined;
	let nextRequestId = 0;
	const header = {
		protocol: 1,
		sessionId: "worker-test",
	} as const;
	const receiveFn = (message: Message) => {
		if (server === undefined) throw new Error("Server is not initialized.");
		server.receiveFn(structuredClone(message));
	};
	const acknowledgeSaveFn = (
		write: Extract<
			Message,
			{
				kind: "host-request";
			}
		>,
	) =>
		receiveFn({
			...header,
			kind: "host-reply",
			hostRequestId: write.hostRequestId,
			outcome: {
				kind: "ok",
				receipt: {
					writeId: `write:${write.hostRequestId}`,
					slot: write.payload.slot,
					savedAtUnixMs: clock.currentTimeMillisUnsafe(),
				},
			},
		});
	server = yield* createGameWorkerServerFx({
		createExecutionFx: createTestEngineExecutionFx,
		postMessageFn: (outgoing) => {
			// Measure send admission; receiver decoding must not shift cadence evidence.
			const sentAtMs = Number(clock.monotonicTimeNanosUnsafe()) / 1_000_000;
			const message = GameWorkerProtocolSchema.parse(structuredClone(outgoing));
			messages.push(message);
			sentAt.push(sentAtMs);
			for (const listenerFn of listeners) listenerFn(message);
			if (autoAck && message.kind === "view")
				queueMicrotask(() =>
					receiveFn({
						...header,
						kind: "view-ack",
						publicationId: message.frame.publicationId,
					}),
				);
			if (autoSave && message.kind === "host-request")
				queueMicrotask(() => acknowledgeSaveFn(message));
		},
	}).pipe(Scope.provide(scope));
	const waitFn = <Selected extends Message>(
		predicate: (message: Message) => message is Selected,
	): Promise<Selected> => {
		const found = messages.find(predicate);
		if (found !== undefined) return Promise.resolve(found);
		return new Promise((resolve) => {
			const listenerFn = (message: Message) => {
				if (predicate(message)) {
					listeners.delete(listenerFn);
					resolve(message);
				}
			};
			listeners.add(listenerFn);
		});
	};
	const sendFn = (operation: GameWorkerProtocolSchema.Operation) => {
		const requestId = ++nextRequestId;
		receiveFn({
			...header,
			kind: "request",
			requestId,
			operation,
		});
		return requestId;
	};
	const replyFn = (id: number) =>
		waitFn((message): message is Reply => message.kind === "reply" && message.requestId === id);
	const requestFn = async (operation: GameWorkerProtocolSchema.Operation) => {
		const reply = await replyFn(sendFn(operation));
		if (reply.outcome.kind === "error") throw reply.outcome.error;
		return reply.outcome.result;
	};
	const openFn = (overrides: Partial<GameWorkerProtocolSchema.Open> = {}) =>
		requestFn({
			op: "session.open",
			payload: {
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
					kind: "none",
				},
				...overrides,
			},
		});
	return {
		server,
		header,
		messages,
		sentAt,
		receiveFn,
		sendFn,
		replyFn,
		waitFn,
		requestFn,
		openFn,
		acknowledgeSaveFn,
		disposeFn: () => Effect.runPromise(Scope.close(scope, Exit.void)),
	};
});
