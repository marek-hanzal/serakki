import { Effect } from "effect";
import { sql, type Kysely } from "kysely";
import type { Database } from "~/database/type/Database";
import { resolveAuthReturnFx } from "~/authentication/fx/resolveAuthReturnFx";
import type { HostedAuth } from "~/authentication/type/HostedAuth";
import { RegistrationError } from "../error/RegistrationError";
import type { RegistrationRequestSchema } from "../schema/RegistrationRequestSchema";
import type { RegisteredRouter } from "@tanstack/react-router";

/** The submitted Terms intent leads directly to verified account settlement on Welcome. */
export const requestHostedRegistrationFx = Effect.fn("requestHostedRegistrationFx")(function* ({
	router,
	auth,
	database,
	input,
	myOrigin,
	apiOrigin,
	signal,
}: requestHostedRegistrationFx.Props) {
	if (!myOrigin || !apiOrigin)
		return yield* Effect.fail(
			new RegistrationError({
				reason: "unavailable",
			}),
		);
	// An Auth identity alone may still be waiting for registration settlement.
	const registered = yield* Effect.tryPromise({
		try: () =>
			sql<{
				found: boolean;
			}>`SELECT EXISTS (
				SELECT 1 FROM auth."user" AS account
				JOIN user_terms AS terms ON terms."user" = account.id
				JOIN stripe AS billing ON billing."user" = account.id
				WHERE lower(account.email) = ${input.email.toLowerCase()}
			) AS found`.execute(database),
		catch: () =>
			new RegistrationError({
				reason: "unavailable",
			}),
	});
	if (registered.rows[0]?.found)
		return yield* Effect.fail(
			new RegistrationError({
				reason: "exists",
			}),
		);
	const destination =
		input.return === undefined
			? undefined
			: yield* resolveAuthReturnFx({
					router,
					value: input.return,
					origins: [
						myOrigin,
					],
					fallback: new URL(
						router.buildLocation({
							to: "/my/dashboard/catalog",
						}).href,
						myOrigin,
					).href,
				});
	const callback = new URL(
		router.buildLocation({
			to: "/my/welcome",
		}).href,
		myOrigin,
	);
	const errorCallback = new URL(
		router.buildLocation({
			to: "/register/link-expired",
		}).href,
		myOrigin,
	);
	if (destination !== undefined) callback.searchParams.set("return", destination);
	if (destination !== undefined) errorCallback.searchParams.set("return", destination);
	const callbackURL = callback.href;
	return yield* auth.requestFx(
		"sign-in/magic-link",
		new Request(new URL("/api/registration", apiOrigin), {
			signal,
			method: "POST",
			headers: {
				"Content-Type": "application/json",
				Origin: myOrigin,
			},
			body: JSON.stringify({
				email: input.email,
				callbackURL,
				newUserCallbackURL: callbackURL,
				errorCallbackURL: errorCallback.href,
			}),
		}),
	);
});

export namespace requestHostedRegistrationFx {
	export interface Props {
		readonly router: RegisteredRouter;
		readonly auth: HostedAuth;
		readonly database: Kysely<Database>;
		readonly input: RegistrationRequestSchema.Type;
		readonly myOrigin: string | undefined;
		readonly apiOrigin: string | undefined;
		readonly signal: AbortSignal;
	}
}
