import { Context, type Effect } from "effect";

/** Native admission for Game's confirmed reset of its whole data root. */
export interface ApplicationHardReset {
	readonly requestFx: Effect.Effect<void, unknown>;
}

export const ApplicationHardReset = Context.Service<ApplicationHardReset>("ApplicationHardReset");
