import { clientOpenFn } from "~/application-backend/serverfn/clientOpenFn";
import { clientCloseFn } from "~/application-backend/serverfn/clientCloseFn";
import { Deferred, Effect, Fiber } from "effect";
import { EventSource } from "eventsource";
import { BackendEventSchema } from "~/application-backend/schema/BackendEventSchema";
import type { BackendConnection } from "~/backend-connection/service/BackendConnection";
import { RuntimeIdentityFx } from "~/runtime-identity/context/RuntimeIdentityFx";

/** Host composition selects native client ownership independently from the optional local event channel. */
export const createBackendConnectionFx = Effect.fn("createBackendConnectionFx")(function* ({
	baseUrl,
	localClient,
	clientId: providedClientId,
	fetchFn = fetch,
	bindClientFn,
	localEvents = false,
}: {
	readonly baseUrl: string;
	readonly localClient: boolean;
	readonly clientId?: string;
	readonly fetchFn?: typeof fetch;
	readonly bindClientFn?: (clientId: string) => Promise<void>;
	readonly localEvents?: boolean;
}) {
	const clientId = providedClientId ?? (yield* yield* RuntimeIdentityFx);
	const eventReady = yield* Deferred.make<void, unknown>();
	const listeners = new Set<() => void>();
	const eventListeners = new Set<(event: BackendEventSchema.Type) => void>();
	let generation: string | undefined;
	let connected = false;
	let closed = false;
	let replaced = false;
	let source: EventSource | undefined;
	const replacedError = new Error("This application session was replaced.");
	const replaceSessionFn = () => {
		if (closed) return;
		replaced = true;
		closed = true;
		generation = undefined;
		source?.close();
		Effect.runSync(Deferred.fail(eventReady, replacedError));
		for (const listenerFn of listeners) listenerFn();
		listeners.clear();
		for (const listenerFn of eventListeners)
			listenerFn({
				type: "session-replaced",
			});
		eventListeners.clear();
	};
	const dispatchFn: typeof fetch = async (input, init) => {
		const headers = new Headers(input instanceof Request ? input.headers : undefined);
		new Headers(init?.headers).forEach((value, key) => headers.set(key, value));
		headers.set("x-serakki-client", clientId);
		const response = await fetchFn(input, {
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
	const eventRequestFn: typeof fetch = async (input, init) => {
		const sentGeneration = generation;
		if (sentGeneration === undefined)
			throw new Error("The local event channel is disconnected.");
		const headers = new Headers(input instanceof Request ? input.headers : undefined);
		new Headers(init?.headers).forEach((value, key) => headers.set(key, value));
		headers.set("x-serakki-generation", sentGeneration);
		const response = await requestFn(input, {
			...init,
			headers,
		});
		if (generation !== sentGeneration)
			throw new Error(
				"The backend connection changed before this request settled. Reread current state before retrying.",
			);
		return response;
	};
	// Opening can claim the server session before a response or SSE connection exists.
	yield* Effect.addFinalizer(() =>
		Effect.promise(async () => {
			const closing =
				!localClient || closed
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
			generation = undefined;
			source?.close();
			Effect.runSync(
				Deferred.fail(eventReady, new Error("The backend connection is closed.")),
			);
			listeners.clear();
			eventListeners.clear();
			await closing;
		}),
	);
	if (bindClientFn !== undefined) yield* Effect.tryPromise(() => bindClientFn(clientId));
	if (localClient) {
		// Opening belongs to this renderer UUID once; an SSE retry can only resume that same owner.
		const opening = yield* Effect.tryPromise(async (signal) => {
			await clientOpenFn({
				fetch: requestFn,
				signal,
			});
		}).pipe(Effect.forkScoped);
		yield* Fiber.join(opening).pipe(Effect.onInterrupt(() => Fiber.interrupt(opening)));
	}
	if (localEvents)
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
				if (event.type === "connected") {
					generation = event.generation;
					Effect.runSync(Deferred.succeed(eventReady, undefined));
					if (connected)
						for (const listenerFn of eventListeners)
							listenerFn({
								type: "reconnected",
							});
					connected = true;
				}
				for (const listenerFn of eventListeners) listenerFn(event);
			};
			eventSource.onerror = (error) => {
				if (closed) return;
				if (error.code === 410) {
					replaceSessionFn();
					return;
				}
				generation = undefined;
				for (const listenerFn of eventListeners)
					listenerFn({
						type: "disconnected",
					});
				if (eventSource.readyState === EventSource.CLOSED)
					Effect.runSync(Deferred.fail(eventReady, error));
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
		...(localEvents
			? {
					localEvents: {
						fetchFn: eventRequestFn,
						readyFx: readyFx.pipe(Effect.andThen(Deferred.await(eventReady))),
						subscribeFn: (listenerFn: (event: BackendEventSchema.Type) => void) => {
							if (closed) return () => {};
							eventListeners.add(listenerFn);
							return () => eventListeners.delete(listenerFn);
						},
					},
				}
			: {}),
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
