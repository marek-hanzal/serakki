import { Context, type Effect, type Scope } from "effect";
import type { MediaUrl } from "~/resource-delivery/type/MediaUrl";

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
		readonly body?: "pack";
		/** Downloads bypass presentation delivery while retaining the admitted body identity. */
		readonly download?: true;
	}

	export interface Session {
		/** Resolves stable media identity synchronously; temporary grants are acquired at load time. */
		readonly readUrlFn: (identity: Identity) => MediaUrl;
	}
}

export const ProjectResourceUrls = Context.Service<ProjectResourceUrls>("ProjectResourceUrls");
