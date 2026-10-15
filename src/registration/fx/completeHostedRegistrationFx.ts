import { Effect } from "effect";
import type { Kysely } from "kysely";
import type { Database } from "~/database/type/Database";
import { withDatabaseTransactionFx } from "~/database/fx/withDatabaseTransactionFx";
import { assignRoleFx } from "~/role/fx/assignRoleFx";
import type { HostedAuth } from "~/authentication/type/HostedAuth";
import { RegistrationError } from "../error/RegistrationError";
import { RegistrationCompletionError } from "../error/RegistrationCompletionError";
import type { RegistrationAcceptance } from "../service/RegistrationAcceptance";

/** Only the current verified caller settles Terms and its fixed default role in one database transaction. */
export const completeHostedRegistrationFx = Effect.fn("completeHostedRegistrationFx")(function* ({
	database,
	auth,
	acceptance,
	request,
	receipt,
}: completeHostedRegistrationFx.Props) {
	const { user, cookies } = yield* auth.readSessionFx(request).pipe(
		Effect.mapError(
			(cause) =>
				new RegistrationCompletionError({
					reason: cause.reason,
					cookies: [],
					cause,
				}),
		),
	);
	yield* Effect.gen(function* () {
		const agreed = yield* acceptance.readFx(receipt, user.email);
		yield* withDatabaseTransactionFx({
			database,
			runFx: (transaction) =>
				Effect.gen(function* () {
					yield* Effect.tryPromise(() =>
						transaction
							.insertInto("user_terms")
							.values({
								user: user.id,
								...agreed,
							})
							.onConflict((conflict) =>
								conflict
									.columns([
										"user",
										"version",
									])
									.doNothing(),
							)
							.execute(),
					);
					yield* assignRoleFx({
						database: transaction,
						grant: {
							user: user.id,
							role: "user",
						},
					});
				}),
		});
	}).pipe(
		Effect.mapError(
			(cause) =>
				new RegistrationCompletionError({
					reason:
						cause instanceof RegistrationError && cause.reason === "acceptance"
							? "acceptance"
							: "unavailable",
					cookies,
					cause,
				}),
		),
	);
	return {
		user,
		cookies,
	};
});

export namespace completeHostedRegistrationFx {
	export interface Props {
		readonly database: Kysely<Database>;
		readonly auth: HostedAuth;
		readonly acceptance: RegistrationAcceptance;
		readonly request: Request;
		readonly receipt: string | undefined;
	}
}
