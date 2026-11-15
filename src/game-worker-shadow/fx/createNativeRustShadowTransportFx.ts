import { Effect } from "effect";
import { isMatching, match, P } from "ts-pattern";
import type { RustShadowTransport } from "~/game-worker-shadow/type/RustShadowTransport";

const requestTimeoutMs = 10_000;

/** One outstanding diagnostic exchange; a lost or mismatched reply permanently retires this channel. */
export const createNativeRustShadowTransportFx = (port: MessagePort, lifetime: MessagePort) =>
	Effect.sync((): RustShadowTransport => {
		let closed = false;
		let pending:
			| {
					readonly kind: RustShadowTransport.Request["kind"];
					readonly resolveFn: (reply: RustShadowTransport.Success) => void;
					readonly rejectFn: (cause: unknown) => void;
					readonly timeout: ReturnType<typeof setTimeout>;
			  }
			| undefined;
		const takePendingFn = () => {
			const request = pending;
			pending = undefined;
			if (request !== undefined) clearTimeout(request.timeout);
			return request;
		};
		const closeFn = () => {
			if (closed) return;
			closed = true;
			port.close();
			lifetime.close();
			takePendingFn()?.rejectFn(new Error("Native shadow channel closed."));
		};
		lifetime.addEventListener("close", closeFn, {
			once: true,
		});
		lifetime.start();
		port.addEventListener("close", closeFn, {
			once: true,
		});
		port.onmessageerror = closeFn;
		port.onmessage = (event: MessageEvent<unknown>) => {
			const request = takePendingFn();
			if (request === undefined) return closeFn();
			const reply = event.data;
			if (
				isMatching(
					{
						kind: "failure",
						cause: P.unknown,
					},
					reply,
				)
			) {
				request.rejectFn(reply.cause);
				return;
			}
			const success = match({
				request: request.kind,
				reply,
			})
				.returnType<RustShadowTransport.Success | undefined>()
				.with(
					{
						request: "initialize",
						reply: {
							kind: "initialized",
							checkpoint: P.instanceOf(Uint8Array),
						},
					},
					({ reply }) => reply,
				)
				.with(
					{
						request: "command",
						reply: {
							kind: "applied",
							reply: P.instanceOf(Uint8Array),
							checkpoint: P.instanceOf(Uint8Array),
						},
					},
					({ reply }) => reply,
				)
				.otherwise(() => undefined);
			if (success !== undefined) request.resolveFn(success);
			else {
				closeFn();
				request.rejectFn(new Error("Invalid native shadow reply."));
			}
		};
		const requestFn = (request: RustShadowTransport.Request) =>
			new Promise<RustShadowTransport.Success>((resolveFn, rejectFn) => {
				if (closed || pending !== undefined) {
					rejectFn(new Error("Native shadow channel is unavailable."));
					return;
				}
				pending = {
					kind: request.kind,
					resolveFn,
					rejectFn,
					timeout: setTimeout(closeFn, requestTimeoutMs),
				};
				try {
					port.postMessage(request);
				} catch {
					closeFn();
				}
			});
		port.start();
		return {
			initializeFn: (source) =>
				requestFn({
					kind: "initialize",
					source,
				}).then((reply) => reply.checkpoint),
			commandFn: (source) =>
				requestFn({
					kind: "command",
					source,
				}).then((reply) =>
					match(reply)
						.with(
							{
								kind: "applied",
							},
							({ reply, checkpoint }) => ({
								reply,
								checkpoint,
							}),
						)
						.otherwise(() => {
							throw new Error("Native command reply is missing.");
						}),
				),
			closeFn,
		};
	});
