import { Effect } from "effect";
import { sql, type Kysely } from "kysely";
import type { RegisteredRouter } from "@tanstack/react-router";
import type { Database } from "~/database/type/Database";
import type { AccountOtpRequestSchema } from "../schema/AccountOtpRequestSchema";
import type { HostedAuth } from "../type/HostedAuth";
import { resolveAuthReturnFx } from "./resolveAuthReturnFx";
import { HostedAuthError } from "../error/HostedAuthError";

/** Only native OTP verification grants a session; intent selects the admitted product destination. */
export const verifyHostedAccountOtpFx = Effect.fn("verifyHostedAccountOtpFx")(function* ({
	auth,
	database,
	router,
	origin,
	input,
	signal,
}: {
	readonly auth: HostedAuth;
	readonly database: Kysely<Database>;
	readonly router: RegisteredRouter;
	readonly origin: string;
	readonly input: AccountOtpRequestSchema.Type;
	readonly signal: AbortSignal;
}) {
	if (input.intent === "login") {
		const { rows } = yield* Effect.tryPromise({
			try: () =>
				sql<{
					found: boolean;
				}>`SELECT EXISTS (SELECT 1 FROM auth."user" WHERE lower(email) = ${input.email.toLowerCase()}) AS found`.execute(
					database,
				),
			catch: () =>
				new HostedAuthError({
					reason: "unavailable",
				}),
		});
		if (!rows[0]?.found)
			return {
				response: new Response(null, {
					status: 400,
				}),
			};
	}
	const destination = yield* resolveAuthReturnFx({
		router,
		value: input.return,
		allowWelcome: input.intent === "login",
		origins: [
			origin,
		],
		fallback: new URL(
			router.buildLocation({
				to: input.intent === "login" ? "/my/profile" : "/my/serapacks",
			}).href,
			origin,
		).href,
	});
	const welcome = new URL(
		router.buildLocation({
			to: "/my/welcome",
		}).href,
		origin,
	);
	if (input.return !== undefined) welcome.searchParams.set("return", destination);
	const response = yield* auth.requestFx(
		"sign-in/email-otp",
		new Request(new URL("/api/auth/verify", origin), {
			method: "POST",
			signal,
			headers: {
				"Content-Type": "application/json",
				Origin: origin,
			},
			body: JSON.stringify({
				email: input.email,
				otp: input.otp,
			}),
		}),
	);
	return {
		response,
		destination: input.intent === "registration" ? welcome.href : destination,
	};
});
