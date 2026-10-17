import { Effect } from "effect";
import { sql, type Kysely } from "kysely";
import type { Database } from "~/database/type/Database";
import { HostedAuthError } from "../error/HostedAuthError";
import { resolveAuthReturnFx } from "./resolveAuthReturnFx";
import type { RegisteredRouter } from "@tanstack/react-router";
import type { LoginRequestSchema } from "../schema/LoginRequestSchema";
import type { HostedAuth } from "../type/HostedAuth";

/** Login never registers an account; an unknown email receives the same acknowledgement without a link. */
export const requestHostedLoginFx = Effect.fn("requestHostedLoginFx")(function* ({
	router,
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
			}>`SELECT EXISTS (SELECT 1 FROM auth."user" WHERE lower(email) = ${input.email.toLowerCase()}) AS found`.execute(
				database,
			),
		catch: () =>
			new HostedAuthError({
				reason: "unavailable",
			}),
	});
	if (!result.rows[0]?.found) return undefined;
	const destination = yield* resolveAuthReturnFx({
		router,
		value: input.return,
		origins,
		fallback: new URL(
			router.buildLocation({
				to: "/my/dashboard",
			}).href,
			myOrigin,
		).href,
	});
	const errorCallback = new URL(
		router.buildLocation({
			to: "/login/link-expired",
		}).href,
		myOrigin,
	);
	errorCallback.searchParams.set("return", destination);
	const response = yield* auth
		.requestFx(
			"sign-in/magic-link",
			new Request(new URL("/api/auth/login", apiOrigin), {
				method: "POST",
				headers: {
					"Content-Type": "application/json",
					Origin: myOrigin,
				},
				body: JSON.stringify({
					email: input.email,
					callbackURL: destination,
					errorCallbackURL: errorCallback.href,
				}),
				signal,
			}),
		)
		.pipe(
			Effect.catchTag("HostedAuthError", () =>
				Effect.logWarning("Login delivery unavailable.").pipe(Effect.as(undefined)),
			),
		);
	if (response !== undefined && !response.ok) {
		yield* Effect.logWarning("Login delivery rejected.").pipe(
			Effect.annotateLogs("status", response.status),
		);
		return undefined;
	}
	// Public delivery failures must not reveal whether the account exists.
	return response;
});

export namespace requestHostedLoginFx {
	export interface Props {
		readonly router: RegisteredRouter;
		readonly auth: HostedAuth;
		readonly database: Kysely<Database>;
		readonly input: LoginRequestSchema.Type;
		readonly myOrigin: string | undefined;
		readonly apiOrigin: string | undefined;
		readonly origins: readonly string[];
		readonly signal: AbortSignal;
	}
}
