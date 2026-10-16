import { Context, type Effect } from "effect";
import type { AuthMailError } from "../error/AuthMailError";

/** Branded mail transport never owns accounts, one-time token admission or delivery state. */
export interface AuthMail {
	readonly sendFx: (message: AuthMail.Message) => Effect.Effect<void, AuthMailError>;
}
export const AuthMail = Context.Service<AuthMail>("AuthMail");
export namespace AuthMail {
	export interface Message {
		readonly email: string;
		readonly url: string;
		readonly token: string;
		readonly signal?: AbortSignal;
	}
}
