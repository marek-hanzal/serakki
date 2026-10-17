import { Effect } from "effect";
import type { Kysely } from "kysely";
import type { Database } from "~/database/type/Database";
import type { AuthenticatedUserSchema } from "~/authentication/schema/AuthenticatedUserSchema";
import { StripeError } from "../error/StripeError";
import type { StripeCustomer } from "../service/StripeCustomer";

/** Reuses the sole SQL binding and settles a returned Stripe identity even if the caller disconnects. */
export const ensureStripeCustomerFx = Effect.fn("ensureStripeCustomerFx")(
	({
		database,
		customer,
		user,
	}: {
		readonly database: Kysely<Database>;
		readonly customer: StripeCustomer;
		readonly user: AuthenticatedUserSchema.Type;
	}) =>
		Effect.uninterruptibleMask((restoreFx) =>
			Effect.gen(function* () {
				const unavailable = new StripeError({
					reason: "unavailable",
				});
				const readFx = () =>
					Effect.tryPromise({
						try: () =>
							database
								.selectFrom("stripe")
								.select("customer")
								.where("user", "=", user.id)
								.executeTakeFirst(),
						catch: () => unavailable,
					});
				const existing = yield* readFx();
				if (existing !== undefined) return existing.customer;
				const terms = yield* Effect.tryPromise({
					try: () =>
						database
							.selectFrom("user_terms")
							.select("at")
							.where("user", "=", user.id)
							.executeTakeFirst(),
					catch: () => unavailable,
				});
				// The first acceptance predates every creation attempt. Stripe can forget a key
				// after 24h; revisiting Welcome cannot extend this persisted recovery window.
				if (terms === undefined) return yield* Effect.fail(unavailable);
				const id = yield* restoreFx(
					customer.createFx(user, terms.at.getTime() + 24 * 60 * 60 * 1_000),
				);
				yield* Effect.tryPromise({
					try: () =>
						database
							.insertInto("stripe")
							.values({
								user: user.id,
								customer: id,
							})
							// Both unique keys may race; only the exact stored pair is accepted below.
							.onConflict((conflict) => conflict.doNothing())
							.execute(),
					catch: () => unavailable,
				});
				const stored = yield* readFx();
				if (stored === undefined || stored.customer !== id)
					return yield* Effect.fail(
						new StripeError({
							reason: "source",
						}),
					);
				return stored.customer;
			}),
		),
);
