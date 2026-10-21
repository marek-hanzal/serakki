import { Effect } from "effect";
import type { Kysely } from "kysely";
import type { Database } from "~/database/type/Database";
import type { IdSchema } from "~/game-value/schema/IdSchema";
import { MailCategorySchema } from "../schema/MailCategorySchema";
import { MailSubscriptionError } from "../error/MailSubscriptionError";

/** Only present rows authorize their category; unavailable storage never becomes permission. */
export const readMailSubscriptionsFx = Effect.fn("readMailSubscriptionsFx")(function* ({
	database,
	user,
}: {
	readonly database: Kysely<Database>;
	readonly user: IdSchema.Type;
}) {
	return yield* Effect.tryPromise({
		try: async () => {
			const rows = await database
				.selectFrom("mail_subscription")
				.select("category")
				.where("user", "=", user)
				.orderBy("category")
				.execute();
			return MailCategorySchema.array().parse(rows.map((row) => row.category));
		},
		catch: () => new MailSubscriptionError(),
	});
});
