import { Context, type Effect, type Scope } from "effect";
import type { MediaUrl } from "~/resource-delivery/type/MediaUrl";

/** Resolves already-admitted resource identities without reading their bodies. */
export interface ProjectResourceUrls {
	/** Opens synchronous identity admission for one project without body I/O. */
	readonly openSessionFx: (
		projectId: string,
	) => Effect.Effect<ProjectResourceUrls.Session, never, Scope.Scope>;
}

export namespace ProjectResourceUrls {
	export interface Identity {
		readonly projectId: string;
		readonly resourceUid: number;
		readonly version: string;
		readonly body?: "pack";
	}

	export interface Session {
		/** Resolves a media identity that owns its exact version independently of this admission. */
		readonly readUrlFn: (identity: Identity) => MediaUrl;
	}
}

export const ProjectResourceUrls = Context.Service<ProjectResourceUrls>("ProjectResourceUrls");
