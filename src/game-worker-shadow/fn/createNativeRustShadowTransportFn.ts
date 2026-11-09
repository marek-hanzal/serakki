import { isMatching, P } from "ts-pattern";
import type { RustShadowTransport } from "~/game-worker-shadow/type/RustShadowTransport";

const requestTimeoutMs = 10_000;

/** The replay owner issues one request at a time, including bootstrap. A lost reply ends coverage. */
export const createNativeRustShadowTransportFn = (
	port: MessagePort,
	lifetime: MessagePort,
): RustShadowTransport => {
	let closed = false;
	let pending:
		| {
				readonly resolveFn: (applied: RustShadowTransport.Applied) => void;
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
		takePendingFn()?.rejectFn(new Error("Rust shadow channel closed."));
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
		if (request === undefined) {
			closeFn();
			return;
		}
		const reply = event.data;
		if (
			isMatching(
				{
					kind: "result",
					source: P.string,
				},
				reply,
			)
		) {
			const recordedApplyMs =
				isMatching(
					{
						recordedApplyMs: P.number,
					},
					reply,
				) &&
				Number.isFinite(reply.recordedApplyMs) &&
				reply.recordedApplyMs >= 0
					? reply.recordedApplyMs
					: undefined;
			request.resolveFn({
				source: reply.source,
				recordedApplyMs,
			});
		} else if (
			isMatching(
				{
					kind: "failure",
					cause: P.any,
				},
				reply,
			)
		) {
			request.rejectFn(reply.cause);
		} else {
			closeFn();
			request.rejectFn(new Error("Invalid Rust shadow reply."));
		}
	};

	const requestFn = (request: RustShadowTransport.Request) =>
		new Promise<RustShadowTransport.Applied>((resolveFn, rejectFn) => {
			if (closed || pending !== undefined) {
				rejectFn(new Error("Rust shadow channel is unavailable."));
				return;
			}
			pending = {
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
	return {
		initializeFn: (source, identities) =>
			requestFn({
				kind: "initialize",
				source,
				identities,
			}).then(({ source }) => source),
		applyRecordedFn: (source, identities, measure) =>
			requestFn({
				kind: "apply",
				source,
				identities,
				measure,
			}),
		closeFn,
	};
};
