import { Effect } from "effect";
import type { BackendConnection } from "~/backend-connection/service/BackendConnection";

export const IdleBackendEvents: BackendConnection.LocalEvents = {
	fetchFn: async () => {
		throw new Error("This fixture has no Studio event requests.");
	},
	readyFx: Effect.never,
	subscribeFn: () => () => {},
};
