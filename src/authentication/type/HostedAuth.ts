import type { Effect } from "effect";
import type { HostedAuthError } from "../error/HostedAuthError";
import type { AuthenticatedUserSchema } from "../schema/AuthenticatedUserSchema";

/** One server capability owns Managed Auth transport and verified session admission. */
export interface HostedAuth {
	readonly configured: boolean;
	readonly proxyFx: (path: string, request: Request) => Effect.Effect<Response, HostedAuthError>;
	readonly readSessionFx: (
		request: Request,
	) => Effect.Effect<HostedAuth.Session, HostedAuthError>;
	readonly callbackFx: (props: {
		readonly request: Request;
		readonly path: string;
		readonly successUrl: string;
		readonly errorUrl: string;
	}) => Effect.Effect<Response, HostedAuthError>;
}

export namespace HostedAuth {
	export interface Session {
		readonly user: AuthenticatedUserSchema.Type;
		readonly cookies: readonly string[];
	}
}
