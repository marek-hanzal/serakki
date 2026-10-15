import { Effect } from "effect";
import { sql, type Kysely } from "kysely";
import type { Database } from "~/database/type/Database";
import { HostedAuthError } from "../error/HostedAuthError";
import { resolveAuthReturnFx } from "./resolveAuthReturnFx";
import { HostedAccountRouter } from "~/account-navigation/config/HostedAccountRouter";
import { HostedAccountRouteDefinitions } from "~/account-navigation/config/HostedAccountRouteDefinitions";
import type { LoginRequestSchema } from "../schema/LoginRequestSchema";
import type { HostedAuth } from "../type/HostedAuth";

/** Login never registers an account; an unknown email receives the same acknowledgement without a link. */
export const requestHostedLoginFx = Effect.fn("requestHostedLoginFx")(function* ({
	auth,
	database,
	input,
	myOrigin,
	apiOrigin,
	origins,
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
			}>`SELECT EXISTS (SELECT 1 FROM neon_auth."user" WHERE lower(email) = ${input.email.toLowerCase()}) AS found`.execute(
				database,
			),
		catch: () =>
			new HostedAuthError({
				reason: "unavailable",
			}),
	});
	if (!result.rows[0]?.found) return undefined;
	const destination = yield* resolveAuthReturnFx({
		value: input.return,
		origins,
		fallback: new URL(
			HostedAccountRouter.buildLocation({
				to: "/my/dashboard",
			}).href,
			myOrigin,
		).href,
	});
	const loginError = HostedAccountRouter.buildLocation({
		to: HostedAccountRouteDefinitions.login.path,
		search: {
			error: "link",
		},
	});
	const callback = new URL("/api/auth/callback", apiOrigin);
	callback.searchParams.set("return", destination);
	return yield* auth.proxyFx(
		"sign-in/magic-link",
		new Request(new URL("/api/auth/login", apiOrigin), {
			method: "POST",
			headers: {
				"Content-Type": "application/json",
				Origin: myOrigin,
			},
			body: JSON.stringify({
				email: input.email,
				callbackURL: callback.href,
				errorCallbackURL: new URL(loginError.href, myOrigin).href,
			}),
			signal,
		}),
	);
});

export namespace requestHostedLoginFx {
	export interface Props {
		readonly auth: HostedAuth;
		readonly database: Kysely<Database>;
		readonly input: LoginRequestSchema.Type;
		readonly myOrigin: string | undefined;
		readonly apiOrigin: string | undefined;
		readonly origins: readonly string[];
		readonly signal: AbortSignal;
	}
}
