import { Effect, Queue } from "effect";
import type { BackendEventSchema } from "~/application-backend/schema/BackendEventSchema";
import type { BackendClient, BackendClients } from "~/application-backend/service/BackendClients";

/** Streams carry current notifications only; disconnect settles pending commands without replay. */
export const createBackendClientsFx = Effect.fn("createBackendClientsFx")(function* () {
	const clients = new Map<string, BackendClient>();
	const listeners = new Set<(client: BackendClient) => void>();
	const disconnectFn = (client: BackendClient) => {
		if (clients.get(client.id) !== client) return;
		clients.delete(client.id);
		Effect.runSync(Queue.shutdown(client.events));
		for (const listenerFn of listeners) listenerFn(client);
	};
	const ownership: BackendClients = {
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
			for (const client of clients.values()) disconnectFn(client);
			listeners.clear();
		},
	};
	return ownership;
});
