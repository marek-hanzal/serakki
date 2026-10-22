import { Effect } from "effect";
import type { Kysely } from "kysely";
import { withDatabaseTransactionFx } from "~/database/fx/withDatabaseTransactionFx";
import type { Database } from "~/database/type/Database";
import { IdSchema } from "~/game-value/schema/IdSchema";
import { StripeError } from "../error/StripeError";
import type { StripeEntitlementSource } from "../service/StripeEntitlementSource";
import type { PurchaseContracts } from "~/purchase-contract/service/PurchaseContracts";

/** The Customer lock precedes Stripe I/O; readers see either complete committed snapshot, never a cleared gap. */
export const syncStripeEntitlementsFx = Effect.fn("syncStripeEntitlementsFx")(function* ({
	database,
	source,
	customer,
	contracts,
}: syncStripeEntitlementsFx.Props) {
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
						.select([
							"user",
							"customer",
						])
						.where("customer", "=", admittedCustomer)
						.forUpdate()
						.executeTakeFirst(),
				);
				if (!binding)
					return yield* Effect.fail(
						new StripeError({
							reason: "source",
						}),
					);
				const products = yield* source
					.readFx(
						admittedCustomer,
						contracts === undefined
							? undefined
							: (order) => contracts.confirmFx(binding.user, order, transaction),
					)
					.pipe(Effect.interruptible);
				yield* Effect.tryPromise(() =>
					transaction
						.deleteFrom("product")
						.where("customer", "=", binding.customer)
						.execute(),
				);
				if (products.length > 0)
					yield* Effect.tryPromise(() =>
						transaction
							.insertInto("product")
							.values(
								products.map((product) => ({
									user: binding.user,
									customer: binding.customer,
									id: product.id,
									code: product.code,
								})),
							)
							.execute(),
					);
				const entitlements = products.flatMap((product) =>
					product.features.map((feature) => ({
						user: binding.user,
						customer: binding.customer,
						product: product.id,
						feature,
					})),
				);
				if (entitlements.length > 0)
					yield* Effect.tryPromise(() =>
						transaction.insertInto("entitlement").values(entitlements).execute(),
					);
				return products;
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

export namespace syncStripeEntitlementsFx {
	export interface Props {
		readonly database: Kysely<Database>;
		readonly source: Pick<StripeEntitlementSource, "readFx">;
		readonly customer: string;
		readonly contracts?: Pick<PurchaseContracts, "confirmFx">;
	}
}
