import { sql } from "kysely";
import type { Migration } from "kysely/migration";

export const MailSubscriptionMigration: Migration = {
	async up(db) {
		await db.schema
			.createTable("mail_subscription")
			.addColumn("user", "uuid", (column) => column.notNull())
			.addColumn("category", "text", (column) => column.notNull())
			.addColumn("at", "timestamptz", (column) =>
				column.notNull().defaultTo(sql`clock_timestamp()`),
			)
			.addPrimaryKeyConstraint("mail_subscription_[user,category]_pk", [
				"user",
				"category",
			])
			.addCheckConstraint(
				"mail_subscription_[category]_check",
				sql`category in ('release', 'paid-dlc', 'free-dlc')`,
			)
			.addForeignKeyConstraint(
				"mail_subscription_[user]_fk",
				[
					"user",
				],
				"auth.user",
				[
					"id",
				],
				(constraint) => constraint.onDelete("cascade"),
			)
			.execute();
	},
};
