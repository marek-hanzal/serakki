import { Effect } from "effect";
import type { Kysely } from "kysely";
import { withDatabaseTransactionFx } from "~/database/fx/withDatabaseTransactionFx";
import type { Database } from "~/database/type/Database";
import { IdSchema } from "~/game-value/schema/IdSchema";
import { StripeError } from "../error/StripeError";
import type { StripeLicenseSource } from "../service/StripeLicenseSource";

/** Serializes the Stripe read itself, then appends one complete processing observation atomically. */
export const syncStripeLicensesFx = Effect.fn("syncStripeLicensesFx")(function* ({
	database,
	source,
	customer,
}: syncStripeLicensesFx.Props) {
	const admittedCustomer = yield* Effect.try({
		try: () => IdSchema.parse(customer),
		catch: () =>
			new StripeError({
				reason: "source",
			}),
	});
	return yield* withDatabaseTransactionFx({
		database,
		runFx: (transaction) =>
			Effect.gen(function* () {
				const binding = yield* Effect.tryPromise(() =>
					transaction
						.selectFrom("stripe")
						.select("customer")
						.where("customer", "=", admittedCustomer)
						.forUpdate()
						.executeTakeFirst(),
				);
				if (binding === undefined)
					return yield* Effect.fail(
						new StripeError({
							reason: "source",
						}),
					);
				// B cannot fetch Stripe until A has committed or rolled back this Customer.
				const outcomes = yield* source
					.readOutcomesFx(admittedCustomer)
					.pipe(Effect.interruptible);
				const previous = yield* Effect.tryPromise(() =>
					transaction
						.selectFrom("stripe_license")
						.distinctOn("product")
						.select([
							"product",
							"license",
							"state",
						])
						.where("customer", "=", admittedCustomer)
						.orderBy("product")
						.orderBy("at", "desc")
						.execute(),
				);
				const recorded = new Map(
					outcomes.map((outcome) => [
						outcome.product,
						outcome,
					]),
				);
				// A complete fresh read cannot leave an older, now-absent Product active.
				for (const outcome of previous) {
					if (!recorded.has(outcome.product))
						recorded.set(outcome.product, {
							...outcome,
							state: "inactive",
						});
				}
				const observation = [
					...recorded.values(),
				];
				if (observation.length > 0)
					yield* Effect.tryPromise(() =>
						transaction
							.insertInto("stripe_license")
							.values(
								observation.map((outcome) => ({
									...outcome,
									customer: admittedCustomer,
								})),
							)
							.execute(),
					);
				return observation;
			}),
	}).pipe(
		Effect.mapError((cause) =>
			cause instanceof StripeError
				? cause
				: new StripeError({
						reason: "unavailable",
					}),
		),
	);
});

export namespace syncStripeLicensesFx {
	export interface Props {
		readonly database: Kysely<Database>;
		readonly source: StripeLicenseSource;
		readonly customer: string;
	}
}
