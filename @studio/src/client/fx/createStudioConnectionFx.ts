import { Deferred, Effect } from "effect";
import { createBackendConnectionFx } from "~/client/fx/createBackendConnectionFx";
import { StudioEventSchema } from "~studio/client/schema/StudioEventSchema";
import type { StudioConnection } from "~studio/client/service/StudioConnection";

/** Studio's event channel follows Game's notification stream; only its correlated requests bind to an SSE generation. */
export const createStudioConnectionFx = Effect.fn("createStudioConnectionFx")(function* ({
	baseUrl,
	bindClientFn,
}: {
	readonly baseUrl: string;
	readonly bindClientFn: (clientId: string) => Promise<void>;
}) {
	const eventReady = yield* Deferred.make<void, unknown>();
	const eventListeners = new Set<(event: StudioEventSchema.Type) => void>();
	let generation: string | undefined;
	let connected = false;
	let ended = false;
	const notifyFn = (event: StudioEventSchema.Type) => {
		for (const listenerFn of eventListeners) listenerFn(event);
	};
	const connection = yield* createBackendConnectionFx<StudioEventSchema.Type>({
		baseUrl,
		bindClientFn,
		observer: {
			schema: StudioEventSchema,
			eventFn: (event) => {
				if (event.type === "connected") {
					generation = event.generation;
					Effect.runSync(Deferred.succeed(eventReady, undefined));
					if (connected)
						notifyFn({
							type: "reconnected",
						});
					connected = true;
				}
				notifyFn(event);
			},
			errorFn: (error, closed) => {
				generation = undefined;
				notifyFn({
					type: "disconnected",
				});
				if (closed) Effect.runSync(Deferred.fail(eventReady, error));
			},
			endFn: (cause, replaced) => {
				ended = true;
				generation = undefined;
				Effect.runSync(Deferred.fail(eventReady, cause));
				if (replaced)
					notifyFn({
						type: "session-replaced",
					});
				eventListeners.clear();
			},
		},
	});
	const eventRequestFn: typeof fetch = async (input, init) => {
		const sentGeneration = generation;
		if (sentGeneration === undefined)
			throw new Error("The local event channel is disconnected.");
		const headers = new Headers(input instanceof Request ? input.headers : undefined);
		new Headers(init?.headers).forEach((value, key) => headers.set(key, value));
		headers.set("x-serakki-generation", sentGeneration);
		const response = await connection.fetchFn(input, {
			...init,
			headers,
		});
		if (generation !== sentGeneration)
			throw new Error(
				"The backend connection changed before this request settled. Reread current state before retrying.",
			);
		return response;
	};
	return {
		...connection,
		localEvents: {
			fetchFn: eventRequestFn,
			readyFx: connection.readyFx.pipe(Effect.andThen(Deferred.await(eventReady))),
			subscribeFn: (listenerFn: (event: StudioEventSchema.Type) => void) => {
				if (ended) return () => {};
				eventListeners.add(listenerFn);
				return () => eventListeners.delete(listenerFn);
			},
		},
	} satisfies StudioConnection;
});
