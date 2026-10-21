import { Clock, Effect } from "effect";
import { sql, type Kysely } from "kysely";
import type { Database } from "~/database/type/Database";
import { withDatabaseTransactionFx } from "~/database/fx/withDatabaseTransactionFx";
import type { HostedAuth } from "~/authentication/type/HostedAuth";
import { RegistrationCompletionError } from "../error/RegistrationCompletionError";
import type { StripeCustomer } from "~/stripe/service/StripeCustomer";
import { ensureStripeCustomerFx } from "~/stripe/fx/ensureStripeCustomerFx";
import type { WelcomeMail } from "~/authentication-mail/service/WelcomeMail";

/** Only the current verified caller settles Terms and its fixed default role in one database transaction. */
export const completeHostedRegistrationFx = Effect.fn("completeHostedRegistrationFx")(function* ({
	database,
	session,
	customer,
	welcome,
}: completeHostedRegistrationFx.Props) {
	const { user, cookies } = session;
	const completed = yield* Effect.gen(function* () {
		const existing = yield* Effect.tryPromise(() =>
			database
				.selectFrom("user_terms")
				.innerJoin("stripe", "stripe.user", "user_terms.user")
				.select("user_terms.user")
				.where("user_terms.user", "=", user.id)
				.executeTakeFirst(),
		);
		// A completed revisit must not restore a revoked role or repeat account setup.
		if (existing !== undefined) return true;
		const now = yield* Clock.currentTimeMillis;
		yield* withDatabaseTransactionFx({
			database,
			runFx: (transaction) =>
				Effect.gen(function* () {
					yield* Effect.tryPromise(() =>
						transaction
							.insertInto("user_terms")
							.values({
								user: user.id,
								at: new Date(now),
							})
							.onConflict((conflict) => conflict.column("user").doNothing())
							.execute(),
					);
					// Admin owns comma-separated roles. Welcome adds only user and preserves root.
					yield* Effect.tryPromise(() =>
						sql`
							UPDATE auth."user" SET role = CASE
								WHEN coalesce(role, '') = '' THEN 'user'
								WHEN 'user' = ANY(string_to_array(role, ',')) THEN role
								ELSE role || ',user'
							END
							WHERE id = ${user.id}::uuid
						`.execute(transaction),
					);
				}),
		});
		yield* ensureStripeCustomerFx({
			database,
			customer,
			user,
		});
		return false;
	}).pipe(
		Effect.mapError(
			(cause) =>
				new RegistrationCompletionError({
					cookies,
					cause,
				}),
		),
	);
	// Account settlement stays usable during a mail outage; revisits never repeat welcome delivery.
	if (!completed)
		yield* welcome
			.sendFx(user)
			.pipe(
				Effect.catchTag("MailError", () =>
					Effect.logWarning("Registration welcome mail unavailable."),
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
		readonly session: HostedAuth.Session;
		readonly customer: StripeCustomer;
		readonly welcome: WelcomeMail;
	}
}
