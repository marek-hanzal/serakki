import { Effect } from "effect";
import type { Kysely } from "kysely";
import { z } from "zod";
import type { Database } from "~/database/type/Database";
import { EntitlementSchema } from "../schema/EntitlementSchema";

/** Reads the current snapshot per source/feature for exactly the admitted account, without Stripe I/O. */
export const readEntitlementsFx = Effect.fn("readEntitlementsFx")(function* ({
	database,
	user,
}: {
	readonly database: Kysely<Database>;
	readonly user: string;
}) {
	const rows = yield* Effect.tryPromise(() =>
		database
			.selectFrom("entitlement")
			.innerJoin("product", (join) =>
				join
					.onRef("product.user", "=", "entitlement.user")
					.onRef("product.customer", "=", "entitlement.customer")
					.onRef("product.id", "=", "entitlement.product"),
			)
			.select([
				"entitlement.product",
				"product.code",
				"entitlement.feature",
			])
			.where("entitlement.user", "=", user)
			.orderBy("entitlement.product")
			.orderBy("entitlement.feature")
			.execute(),
	);
	return yield* Effect.try(() => z.array(EntitlementSchema).parse(rows));
});
