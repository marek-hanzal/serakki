import { Effect, Fiber } from "effect";
import { EventSource } from "eventsource";
import { BackendEventSchema } from "~/application-backend/schema/BackendEventSchema";
import { clientCloseFn } from "~/application-backend/serverfn/clientCloseFn";
import { clientOpenFn } from "~/application-backend/serverfn/clientOpenFn";
import type { BackendConnection } from "~/backend-connection/service/BackendConnection";
import { RuntimeIdentityFx } from "~/runtime-identity/context/RuntimeIdentityFx";

/** The Electron client owns finite HTTP and a reconnecting session-replacement notification channel. */
export const createBackendConnectionFx = Effect.fn("createBackendConnectionFx")(function* ({
	baseUrl,
	bindClientFn,
}: {
	readonly baseUrl: string;
	readonly bindClientFn: (clientId: string) => Promise<void>;
}) {
	const clientId = yield* yield* RuntimeIdentityFx;
	const listeners = new Set<() => void>();
	let closed = false;
	let replaced = false;
	let source: EventSource | undefined;
	const replacedError = new Error("This application session was replaced.");
	const replaceSessionFn = () => {
		if (closed) return;
		replaced = true;
		closed = true;
		source?.close();
		for (const listenerFn of listeners) listenerFn();
		listeners.clear();
	};
	const dispatchFn: typeof fetch = async (input, init) => {
		const headers = new Headers(input instanceof Request ? input.headers : undefined);
		new Headers(init?.headers).forEach((value, key) => headers.set(key, value));
		headers.set("x-serakki-client", clientId);
		const response = await fetch(input, {
			...init,
			headers,
			credentials: "include",
		});
		if (response.status === 410) {
			replaceSessionFn();
			throw replacedError;
		}
		return response;
	};
	const sendFn: typeof fetch = async (input, init) => {
		if (closed) throw new Error("The backend connection is closed.");
		return dispatchFn(input, init);
	};
	const requestFn: typeof fetch = async (input, init) => {
		const response = await sendFn(input, init);
		// Consume finite responses before publication; retirement also rejects a delayed response body.
		const body = await response.arrayBuffer();
		if (closed)
			throw new Error(
				"The backend connection changed before this request settled. Reread current state before retrying.",
			);
		const settled = new Response(
			[
				204,
				205,
				304,
			].includes(response.status)
				? null
				: body,
			{
				status: response.status,
				statusText: response.statusText,
				headers: response.headers,
			},
		);
		if (!settled.ok) throw settled;
		return settled;
	};
	// Opening can claim the server session before a response or SSE connection exists.
	yield* Effect.addFinalizer(() =>
		Effect.promise(async () => {
			const closing = closed
				? undefined
				: clientCloseFn({
						// Start prepares its POST asynchronously; this exact cleanup outlives public admission.
						fetch: (input, init) =>
							dispatchFn(input, {
								...init,
								keepalive: true,
							}),
					}).catch(() => undefined);
			closed = true;
			source?.close();
			listeners.clear();
			await closing;
		}),
	);
	yield* Effect.tryPromise(() => bindClientFn(clientId));
	// Opening belongs to this renderer UUID once; an SSE retry can only resume that same owner.
	const opening = yield* Effect.tryPromise(async (signal) => {
		await clientOpenFn({
			fetch: requestFn,
			signal,
		});
	}).pipe(Effect.forkScoped);
	yield* Fiber.join(opening).pipe(Effect.onInterrupt(() => Fiber.interrupt(opening)));
	yield* Effect.sync(() => {
		const eventSource = new EventSource(`${baseUrl}/events`, {
			fetch: sendFn,
			withCredentials: true,
		});
		source = eventSource;
		eventSource.onmessage = (message) => {
			if (closed) return;
			let candidate: unknown;
			try {
				candidate = JSON.parse(message.data);
			} catch {
				return;
			}
			const parsed = BackendEventSchema.safeParse(candidate);
			if (!parsed.success) return;
			const event = parsed.data;
			if (event.type === "session-replaced") {
				replaceSessionFn();
				return;
			}
		};
		eventSource.onerror = (error) => {
			if (closed) return;
			if (error.code === 410) {
				replaceSessionFn();
				return;
			}
		};
	});
	const readyFx = Effect.suspend(() => {
		if (replaced) return Effect.fail(replacedError);
		if (closed) return Effect.fail(new Error("The backend connection is closed."));
		return Effect.void;
	});
	return {
		baseUrl,
		fetchFn: requestFn,
		readyFx,
		subscribeSessionReplacedFn: (listenerFn) => {
			if (replaced) {
				listenerFn();
				return () => {};
			}
			listeners.add(listenerFn);
			return () => listeners.delete(listenerFn);
		},
	} satisfies BackendConnection;
});
