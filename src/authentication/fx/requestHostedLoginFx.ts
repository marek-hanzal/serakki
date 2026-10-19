import { Effect } from "effect";
import { sql, type Kysely } from "kysely";
import type { Database } from "~/database/type/Database";
import { HostedAuthError } from "../error/HostedAuthError";
import { UnknownAccountError } from "../error/UnknownAccountError";
import type { LoginRequestSchema } from "../schema/LoginRequestSchema";
import type { HostedAuth } from "../type/HostedAuth";

/** Login never registers an account; only an existing email may request a sign-in code. */
export const requestHostedLoginFx = Effect.fn("requestHostedLoginFx")(function* ({
	auth,
	database,
	input,
	myOrigin,
	apiOrigin,
	signal,
}: requestHostedLoginFx.Props) {
	if (!myOrigin || !apiOrigin)
		return yield* Effect.fail(
			new HostedAuthError({
				reason: "unavailable",
			}),
		);
	const result = yield* Effect.tryPromise({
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
	if (!result.rows[0]?.found) return yield* Effect.fail(new UnknownAccountError());
	const response = yield* auth.requestFx(
		"email-otp/send-verification-otp",
		new Request(new URL("/api/auth/login", apiOrigin), {
			method: "POST",
			headers: {
				"Content-Type": "application/json",
				Origin: myOrigin,
			},
			body: JSON.stringify({
				email: input.email,
				type: "sign-in",
			}),
			signal,
		}),
	);
	if (!response.ok)
		return yield* Effect.fail(
			new HostedAuthError({
				reason: "unavailable",
			}),
		);
	return response;
});

export namespace requestHostedLoginFx {
	export interface Props {
		readonly auth: HostedAuth;
		readonly database: Kysely<Database>;
		readonly input: LoginRequestSchema.Type;
		readonly myOrigin: string | undefined;
		readonly apiOrigin: string | undefined;
		readonly signal: AbortSignal;
	}
}
