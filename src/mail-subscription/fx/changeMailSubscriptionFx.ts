import { Effect } from "effect";
import { type Kysely, sql } from "kysely";
import type { Database } from "~/database/type/Database";
import type { IdSchema } from "~/game-value/schema/IdSchema";
import { withDatabaseTransactionFx } from "~/database/fx/withDatabaseTransactionFx";
import { MailCategorySchema } from "../schema/MailCategorySchema";
import type { MailSubscriptionChangeSchema } from "../schema/MailSubscriptionChangeSchema";
import { MailSubscriptionError } from "../error/MailSubscriptionError";
import { readMailSubscriptionsFx } from "./readMailSubscriptionsFx";

/** An accepted intent settles atomically; retries retain the original opt-in time. */
export const changeMailSubscriptionFx = ({
	database,
	user,
	change,
}: {
	readonly database: Kysely<Database>;
	readonly user: IdSchema.Type;
	readonly change: MailSubscriptionChangeSchema.Type;
}) =>
	withDatabaseTransactionFx({
		database,
		runFx: (transaction) =>
			Effect.gen(function* () {
				// Serialize single/all overlap even when this account has no subscription rows yet.
				yield* Effect.tryPromise(() =>
					sql`select pg_advisory_xact_lock(hashtextextended(${`mail-subscription:${user}`}, 0))`.execute(
						transaction,
					),
				);
				const categories =
					change.category === "all"
						? MailCategorySchema.options
						: [
								change.category,
							];
				yield* Effect.tryPromise(async () => {
					if (change.subscribed)
						await transaction
							.insertInto("mail_subscription")
							.values(
								categories.map((category) => ({
									user,
									category,
								})),
							)
							.onConflict((conflict) =>
								conflict
									.columns([
										"user",
										"category",
									])
									.doNothing(),
							)
							.execute();
					else
						await transaction
							.deleteFrom("mail_subscription")
							.where("user", "=", user)
							.where("category", "in", categories)
							.execute();
				});
				return yield* readMailSubscriptionsFx({
					database: transaction,
					user,
				});
			}),
	}).pipe(Effect.mapError(() => new MailSubscriptionError()));
