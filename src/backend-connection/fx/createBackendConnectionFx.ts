import { Deferred, Effect } from "effect";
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
	if (bindClientFn !== undefined) yield* Effect.tryPromise(() => bindClientFn(clientId));
	yield* Effect.acquireRelease(
		Effect.sync(() => {
			const source = new EventSource(`${baseUrl}/events`, {
				fetch: requestFn,
				withCredentials: true,
			});
			source.onmessage = (message) => {
				let candidate: unknown;
				try {
					candidate = JSON.parse(message.data);
				} catch {
					return;
				}
				const parsed = BackendEventSchema.safeParse(candidate);
				if (!parsed.success) return;
				const event = parsed.data;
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
			source.onerror = (error) => {
				for (const listenerFn of listeners)
					listenerFn({
						type: "disconnected",
					});
				if (source.readyState === EventSource.CLOSED)
					Effect.runSync(Deferred.fail(ready, error));
			};
			return source;
		}),
		(source) =>
			Effect.sync(() => {
				void requestFn(`${baseUrl}/client/close`, {
					method: "POST",
					keepalive: true,
				}).catch(() => undefined);
				closed = true;
				source.close();
				listeners.clear();
			}),
	);
	return {
		baseUrl,
		clientId,
		fetchFn: requestFn,
		readyFx: Deferred.await(ready),
		subscribeFn: (listenerFn) => {
			listeners.add(listenerFn);
			return () => listeners.delete(listenerFn);
		},
	} satisfies BackendConnection;
});
