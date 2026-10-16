import type { Effect } from "effect";
import type { HostedAuthError } from "../error/HostedAuthError";
import type { AuthenticatedUserSchema } from "../schema/AuthenticatedUserSchema";

/** Native hosted Auth owns session admission; application routes own public endpoint admission. */
export interface HostedAuth {
	readonly configured: boolean;
	readonly requestFx: (
		path: string,
		request: Request,
	) => Effect.Effect<Response, HostedAuthError>;
	readonly readSessionFx: (
		request: Request,
	) => Effect.Effect<HostedAuth.Session, HostedAuthError>;
	readonly callbackFx: (props: {
		readonly request: Request;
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
