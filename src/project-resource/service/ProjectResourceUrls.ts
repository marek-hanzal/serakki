import { Context, type Effect, type Scope } from "effect";

/** Resolves already-admitted resource identities without reading their bodies. */
export interface ProjectResourceUrls {
	/** Opens synchronously without body I/O; the consumer retains the lease until its users stop. */
	readonly openSessionFx: Effect.Effect<ProjectResourceUrls.Session, never, Scope.Scope>;
}

export namespace ProjectResourceUrls {
	export interface Identity {
		readonly projectId: string;
		readonly resourceUid: string;
		readonly version: string;
	}

	export interface Session {
		/** Synchronously resolves a stable URL; any host URL catalog is admitted before opening. */
		readonly readUrlFn: (identity: Identity) => string;
	}
}

export const ProjectResourceUrls = Context.Service<ProjectResourceUrls>("ProjectResourceUrls");
