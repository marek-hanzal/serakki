import { Effect } from "effect";
import { sql, type Kysely } from "kysely";
import type { Database } from "~/database/type/Database";
import type { HostedAuth } from "~/authentication/type/HostedAuth";
import { RegistrationError } from "../error/RegistrationError";
import type { RegistrationRequestSchema } from "../schema/RegistrationRequestSchema";
import type { createRegistrationCapacityFx } from "./createRegistrationCapacityFx";

/** The submitted Terms intent leads directly to verified account settlement on Welcome. */
export const requestHostedRegistrationFx = Effect.fn("requestHostedRegistrationFx")(function* ({
	auth,
	database,
	input,
	myOrigin,
	apiOrigin,
	signal,
	capacity,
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
	yield* capacity.admitFx(input.email).pipe(
		Effect.mapError(
			(error) =>
				new RegistrationError({
					reason: error.reason === "overcrowded" ? "overcrowded" : "unavailable",
				}),
		),
	);
	return yield* auth.requestFx(
		"email-otp/send-verification-otp",
		new Request(new URL("/api/registration", apiOrigin), {
			signal,
			method: "POST",
			headers: {
				"Content-Type": "application/json",
				Origin: myOrigin,
			},
			body: JSON.stringify({
				email: input.email,
				type: "sign-in",
			}),
		}),
	);
});

export namespace requestHostedRegistrationFx {
	export interface Props {
		readonly auth: HostedAuth;
		readonly database: Kysely<Database>;
		readonly input: RegistrationRequestSchema.Type;
		readonly myOrigin: string | undefined;
		readonly apiOrigin: string | undefined;
		readonly signal: AbortSignal;
		readonly capacity: createRegistrationCapacityFx.Output;
	}
}
