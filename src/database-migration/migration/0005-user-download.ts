import { sql } from "kysely";
import type { Migration } from "kysely/migration";

export const UserDownloadMigration: Migration = {
	async up(db) {
		await db.schema
			.createTable("user_download")
			.addColumn("id", "bigint", (column) => column.generatedAlwaysAsIdentity().primaryKey())
			.addColumn("user", "uuid", (column) => column.notNull())
			.addColumn("url", "text", (column) => column.notNull())
			.addColumn("source", "text", (column) => column.notNull())
			.addColumn("at", "timestamptz", (column) =>
				column.notNull().defaultTo(sql`clock_timestamp()`),
			)
			.addForeignKeyConstraint(
				"user_download_[user]_fk",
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
		await db.schema
			.createIndex("user_download_[user,at]_idx")
			.on("user_download")
			.columns([
				"user",
				"at",
			])
			.execute();
	},
};
