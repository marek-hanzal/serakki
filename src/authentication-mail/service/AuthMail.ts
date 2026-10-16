import { Context, type Effect } from "effect";

/** Mail transport and signed link envelopes never own accounts or delivery state. */
export interface AuthMail {
	readonly handleWebhookFx: (request: Request) => Effect.Effect<Response>;
	readonly openLinkFx: (request: Request) => Effect.Effect<Response>;
}
export const AuthMail = Context.Service<AuthMail>("AuthMail");
