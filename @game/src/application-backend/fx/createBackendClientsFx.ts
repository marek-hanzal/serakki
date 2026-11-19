import { Effect, Queue, Semaphore } from "effect";
import { type BackendEventSchema } from "~/application-backend/schema/BackendEventSchema";
import { type BackendClient } from "~/application-backend/type/BackendClient";
import { type BackendClients } from "~/application-backend/service/BackendClients";
import { RuntimeIdentityFx } from "~/runtime-identity/context/RuntimeIdentityFx";
/** One app identity owns data operations; SSE generations only reconnect its notification transport. */
export const createBackendClientsFx = Effect.fn("createBackendClientsFx")(function* () {
	const identityFx = yield* RuntimeIdentityFx;
	const operations = yield* Semaphore.make(1);
	let activeId: string | undefined;
	const clients = new Map<string, BackendClient>();
	const openings = new Set<{
		readonly id: string;
		retired: boolean;
	}>();
	const disconnectFn = (client: BackendClient) => {
		if (clients.get(client.id) === client) {
			clients.delete(client.id);
		}
		Effect.runSync(Queue.shutdown(client.events));
	};
	const admitFx = <A, E, R>(id: string, operation: Effect.Effect<A, E, R>) =>
		operations.withPermits(1)(
			Effect.suspend((): Effect.Effect<BackendClients.Admission<A>, E, R> => {
				if (activeId !== id)
					return Effect.succeed({
						type: "replaced",
					});
				return operation.pipe(
					Effect.map(
						(value): BackendClients.Admission<A> => ({
							type: "accepted",
							value,
						}),
					),
				);
			}),
		);
	const ownership: BackendClients = {
		isActiveFn: (id) => activeId === id,
		openFx: (id, releasePreviousFx, signal) =>
			Effect.acquireUseRelease(
				Effect.sync(() => {
					const opening = {
						id,
						retired: false,
					};
					openings.add(opening);
					return opening;
				}),
				(opening) =>
					operations.withPermits(1)(
						Effect.gen(function* () {
							if (opening.retired || signal?.aborted) return false;
							if (activeId === id) return true;
							const previousId = activeId;
							activeId = id;
							if (previousId === undefined) return true;
							const previous = clients.get(previousId);
							if (previous !== undefined) {
								previous.sendFn({
									type: "session-replaced",
								});
								clients.delete(previousId);
								// The old stream closes its own queue after writing this terminal notification.
							}
							yield* releasePreviousFx(previousId);
							return true;
						}),
					),
				(opening) =>
					Effect.sync(() => {
						openings.delete(opening);
					}),
			),
		closeActiveFx: (id, generation, releaseFx) =>
			Effect.suspend(() =>
				activeId !== id
					? Effect.void
					: operations.withPermits(1)(
							Effect.gen(function* () {
								if (activeId !== id) return;
								const client = clients.get(id);
								if (
									client !== undefined &&
									generation !== undefined &&
									client.generation !== generation
								)
									return;
								activeId = undefined;
								if (client !== undefined) disconnectFn(client);
								yield* releaseFx(id);
							}),
						),
			),
		retireFx: (id, releaseFx) =>
			Effect.suspend(() => {
				// Termination cannot wait behind unadmitted requests; already accepted work keeps its permit.
				for (const opening of openings) if (opening.id === id) opening.retired = true;
				if (activeId === id) activeId = undefined;
				const client = clients.get(id);
				if (client !== undefined) disconnectFn(client);
				return operations.withPermits(1)(releaseFx(id));
			}),
		withActiveIdFx: (id, operation) => admitFx(id, operation),
		connectFn: (id) => {
			const previous = clients.get(id);
			if (previous !== undefined) disconnectFn(previous);
			const events = Effect.runSync(Queue.unbounded<BackendEventSchema.Type>());
			const client: BackendClient = {
				id,
				generation: Effect.runSync(identityFx),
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
		closeFn: () => {
			for (const opening of openings) opening.retired = true;
			openings.clear();
			activeId = undefined;
			for (const client of clients.values()) disconnectFn(client);
		},
	};
	return ownership;
});
