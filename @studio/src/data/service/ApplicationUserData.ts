import { Context, type Effect } from "effect";

/** Native admission for opening Studio's owned data directory. */
export interface ApplicationUserData {
	readonly openDirectoryFx: Effect.Effect<void, unknown>;
}

export const ApplicationUserData = Context.Service<ApplicationUserData>(
	"studio/ApplicationUserData",
);
