import { Effect, Queue, Semaphore } from "effect";
import type { BackendEventSchema } from "~/application-backend/schema/BackendEventSchema";
import type { BackendClient, BackendClients } from "~/application-backend/service/BackendClients";

/** One app identity owns data operations; SSE generations only reconnect its notification transport. */
export const createBackendClientsFx = Effect.fn("createBackendClientsFx")(function* () {
	const operations = yield* Semaphore.make(1);
	let activeId: string | undefined;
	const clients = new Map<string, BackendClient>();
	const listeners = new Set<(client: BackendClient) => void>();
	const disconnectFn = (client: BackendClient) => {
		if (clients.get(client.id) === client) {
			clients.delete(client.id);
			for (const listenerFn of listeners) listenerFn(client);
		}
		Effect.runSync(Queue.shutdown(client.events));
	};
	const ownership: BackendClients = {
		isActiveFn: (id) => activeId === id,
		openFx: (id, releasePreviousFx) =>
			operations.withPermits(1)(
				Effect.gen(function* () {
					if (activeId === id) return;
					const previousId = activeId;
					activeId = id;
					if (previousId === undefined) return;
					const previous = clients.get(previousId);
					if (previous !== undefined) {
						previous.sendFn({
							type: "session-replaced",
						});
						clients.delete(previousId);
						for (const listenerFn of listeners) listenerFn(previous);
						// The old stream closes its own queue after writing this terminal notification.
					}
					yield* releasePreviousFx(previousId);
				}),
			),
		closeActiveFx: (id, generation, releaseFx) =>
			operations.withPermits(1)(
				Effect.gen(function* () {
					if (activeId !== id) return;
					const client = clients.get(id);
					if (client !== undefined && client.generation !== generation) return;
					activeId = undefined;
					if (client !== undefined) disconnectFn(client);
					yield* releaseFx(id);
				}),
			),
		withActiveFx: <A, E, R>(client: BackendClient, operation: Effect.Effect<A, E, R>) =>
			operations.withPermits(1)(
				Effect.suspend((): Effect.Effect<BackendClients.Admission<A>, E, R> => {
					if (activeId !== client.id)
						return Effect.succeed({
							type: "replaced",
						} as const);
					if (clients.get(client.id) !== client)
						return Effect.succeed({
							type: "reconnected",
						} as const);
					return operation.pipe(
						Effect.map(
							(value): BackendClients.Admission<A> => ({
								type: "accepted",
								value,
							}),
						),
					);
				}),
			),
		connectFn: (id) => {
			const previous = clients.get(id);
			if (previous !== undefined) disconnectFn(previous);
			const events = Effect.runSync(Queue.unbounded<BackendEventSchema.Type>());
			const client: BackendClient = {
				id,
				generation: crypto.randomUUID(),
				events,
				sendFn: (event) => {
					if (clients.get(id) !== client) return false;
					return Effect.runSync(Queue.offer(events, event));
				},
			};
			clients.set(id, client);
			return client;
		},
		disconnectFn,
		readFn: (id, generation) => {
			const client = clients.get(id);
			return generation === undefined || client?.generation === generation
				? client
				: undefined;
		},
		broadcastFn: (event, excludeClient) => {
			for (const client of clients.values()) {
				if (client !== excludeClient) client.sendFn(event);
			}
		},
		subscribeDisconnectFn: (listenerFn) => {
			listeners.add(listenerFn);
			return () => listeners.delete(listenerFn);
		},
		closeFn: () => {
			activeId = undefined;
			for (const client of clients.values()) disconnectFn(client);
			listeners.clear();
		},
	};
	return ownership;
});
