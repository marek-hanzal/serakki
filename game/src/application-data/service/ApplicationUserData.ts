import { Context, type Effect } from "effect";

/** Native admission for the application's owned data directory and confirmed reset. */
export interface ApplicationUserData {
	readonly openDirectoryFx: Effect.Effect<void, unknown>;
	readonly hardResetFx: Effect.Effect<void, unknown>;
}

export const ApplicationUserData = Context.Service<ApplicationUserData>("ApplicationUserData");
