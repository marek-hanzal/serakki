import { Effect } from "effect";
import type { Kysely } from "kysely";
import type { Database } from "~/database/type/Database";
import { withDatabaseTransactionFx } from "~/database/fx/withDatabaseTransactionFx";
import { assignRoleFx } from "~/role/fx/assignRoleFx";
import type { HostedAuth } from "~/authentication/type/HostedAuth";
import { RegistrationError } from "../error/RegistrationError";
import { RegistrationCompletionError } from "../error/RegistrationCompletionError";
import type { RegistrationAcceptance } from "../service/RegistrationAcceptance";
import type { StripeCustomer } from "~/stripe/service/StripeCustomer";
import { ensureStripeCustomerFx } from "~/stripe/fx/ensureStripeCustomerFx";
import type { WelcomeMail } from "~/authentication-mail/service/WelcomeMail";

/** Only the current verified caller settles Terms and its fixed default role in one database transaction. */
export const completeHostedRegistrationFx = Effect.fn("completeHostedRegistrationFx")(function* ({
	database,
	session,
	acceptance,
	receipt,
	customer,
	welcome,
}: completeHostedRegistrationFx.Props) {
	const { user, cookies } = session;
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
							.onConflict((conflict) => conflict.column("user").doNothing())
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
		yield* ensureStripeCustomerFx({
			database,
			customer,
			user,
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
	// Welcome is best effort after account settlement; mail outages must not undo a usable account.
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
		readonly acceptance: RegistrationAcceptance;
		readonly receipt: string | undefined;
		readonly customer: StripeCustomer;
		readonly welcome: WelcomeMail;
	}
}
