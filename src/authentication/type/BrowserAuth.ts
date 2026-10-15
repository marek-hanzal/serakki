import type { Effect } from "effect";
import type { HostedAuthError } from "../error/HostedAuthError";
import type { AuthenticatedUserSchema } from "../schema/AuthenticatedUserSchema";

/** This document's admitted identity and finite credentialed requests share one disposal boundary. */
export interface BrowserAuth {
	readonly user: AuthenticatedUserSchema.Type;
	readonly fetchFn: typeof fetch;
	readonly isRevokedFn: () => boolean;
	readonly signOutFx: Effect.Effect<void, HostedAuthError>;
}
