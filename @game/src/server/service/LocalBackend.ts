import type { Effect, FileSystem, Path } from "effect";
import { type BackendClients } from "~/client/service/BackendClients";

/** Native capabilities every desktop backend installs from Electron main; each application extends it with its own. */
export interface LocalBackend<Event = never> {
	readonly clients: BackendClients<Event>;
	readonly releaseClientFn: (clientId: string) => Promise<void>;
	readonly runPromiseFn: <A, E>(
		operation: Effect.Effect<A, E, FileSystem.FileSystem | Path.Path>,
		options?: Effect.RunOptions,
	) => Promise<A>;
}
