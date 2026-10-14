import { Deferred, Effect, Fiber } from "effect";
import { EventSource } from "eventsource";
import { BackendEventSchema } from "~/application-backend/schema/BackendEventSchema";
import type { BackendConnection } from "~/backend-connection/service/BackendConnection";

/** One scoped SSE subscription and ordinary fetch requests share the selected API origin. */
export const createBackendConnectionFx = Effect.fn("createBackendConnectionFx")(function* ({
	baseUrl,
	clientId = crypto.randomUUID(),
	fetchFn = fetch,
	bindClientFn,
}: {
	readonly baseUrl: string;
	readonly clientId?: string;
	readonly fetchFn?: typeof fetch;
	readonly bindClientFn?: (clientId: string) => Promise<void>;
}) {
	const ready = yield* Deferred.make<void, unknown>();
	const listeners = new Set<(event: BackendEventSchema.Type) => void>();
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
		Effect.runSync(Deferred.fail(ready, replacedError));
		for (const listenerFn of listeners)
			listenerFn({
				type: "session-replaced",
			});
		listeners.clear();
	};
	const requestFn: typeof fetch = async (input, init) => {
		if (closed) throw new Error("The backend connection is closed.");
		const sentGeneration = generation;
		const headers = new Headers(input instanceof Request ? input.headers : undefined);
		new Headers(init?.headers).forEach((value, key) => headers.set(key, value));
		headers.set("x-serakki-client", clientId);
		if (generation !== undefined) headers.set("x-serakki-generation", generation);
		const response = await fetchFn(input, {
			...init,
			headers,
			credentials: "include",
		});
		if (response.status === 410) {
			replaceSessionFn();
			throw replacedError;
		}
		const url = input instanceof Request ? input.url : String(input);
		if (url === `${baseUrl}/events`) return response;
		// Data responses are finite JSON or opaque save bytes. Media and SSE keep their own streaming path.
		const body = await response.arrayBuffer();
		if (closed || generation !== sentGeneration)
			throw new Error(
				"The backend connection changed before this request settled. Reread current state before retrying.",
			);
		return new Response(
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
	};
	// Opening can claim the server session before a response or SSE connection exists.
	yield* Effect.addFinalizer(() =>
		Effect.promise(async () => {
			const closing = closed
				? undefined
				: requestFn(`${baseUrl}/client/close`, {
						method: "POST",
						keepalive: true,
					}).catch(() => undefined);
			closed = true;
			generation = undefined;
			source?.close();
			listeners.clear();
			await closing;
		}),
	);
	if (bindClientFn !== undefined) yield* Effect.tryPromise(() => bindClientFn(clientId));
	// Opening belongs to this renderer UUID once; an SSE retry can only resume that same owner.
	const opening = yield* Effect.tryPromise(async (signal) => {
		const response = await requestFn(`${baseUrl}/client/open`, {
			method: "POST",
			signal,
		});
		if (!response.ok) throw new Error("The backend session could not be opened.");
	}).pipe(Effect.forkScoped);
	yield* Fiber.join(opening).pipe(Effect.onInterrupt(() => Fiber.interrupt(opening)));
	yield* Effect.sync(() => {
		const eventSource = new EventSource(`${baseUrl}/events`, {
			fetch: requestFn,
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
				Effect.runSync(Deferred.succeed(ready, undefined));
				if (connected)
					for (const listenerFn of listeners)
						listenerFn({
							type: "reconnected",
						});
				connected = true;
			}
			for (const listenerFn of listeners) listenerFn(event);
		};
		eventSource.onerror = (error) => {
			if (closed) return;
			if (error.code === 410) {
				replaceSessionFn();
				return;
			}
			generation = undefined;
			for (const listenerFn of listeners)
				listenerFn({
					type: "disconnected",
				});
			if (eventSource.readyState === EventSource.CLOSED)
				Effect.runSync(Deferred.fail(ready, error));
		};
	});
	return {
		baseUrl,
		clientId,
		fetchFn: requestFn,
		readyFx: Effect.suspend(() =>
			replaced ? Effect.fail(replacedError) : Deferred.await(ready),
		),
		subscribeFn: (listenerFn) => {
			if (replaced) {
				listenerFn({
					type: "session-replaced",
				});
				return () => {};
			}
			listeners.add(listenerFn);
			return () => listeners.delete(listenerFn);
		},
	} satisfies BackendConnection;
});
