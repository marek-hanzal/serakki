import type { Effect, FileSystem, Path } from "effect";
import { type BackendClients } from "~/client/service/BackendClients";
import type { createPreferencesFx } from "~/settings/fx/createPreferencesFx";
import type { PreferencesSchema } from "~/settings/schema/PreferencesSchema";

/** Native capabilities every desktop backend installs from Electron main; each application extends it with its own. */
export interface LocalBackend<Event = never> {
	readonly clients: BackendClients<Event>;
	readonly releaseClientFn: (clientId: string) => Promise<void>;
	readonly runPromiseFn: <A, E>(
		operation: Effect.Effect<A, E, FileSystem.FileSystem | Path.Path>,
		options?: Effect.RunOptions,
	) => Promise<A>;
	/** The application's preferences owner; its schema extends the shared core. */
	readonly preferences: createPreferencesFx.Output<PreferencesSchema.Type>;
}
