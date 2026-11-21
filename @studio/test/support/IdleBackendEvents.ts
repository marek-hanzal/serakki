import { Effect } from "effect";
import type { StudioConnection } from "~studio/client/service/StudioConnection";

export const IdleBackendEvents: StudioConnection.LocalEvents = {
	fetchFn: async () => {
		throw new Error("This fixture has no Studio event requests.");
	},
	readyFx: Effect.never,
	subscribeFn: () => () => {},
};
