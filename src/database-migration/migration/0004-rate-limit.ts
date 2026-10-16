import type { Migration } from "kysely/migration";
import { sql } from "kysely";

export const RateLimitMigration: Migration = {
	async up(db) {
		await db.schema
			.createTable("rate_limit")
			.addColumn("user", "uuid", (column) => column.primaryKey())
			.addColumn("expiresAt", "timestamptz", (column) => column.notNull())
			.addColumn("requests", "integer", (column) => column.notNull())
			.addCheckConstraint("rate_limit_[requests]_check", sql`requests > 0`)
			.addForeignKeyConstraint(
				"rate_limit_[user]_fk",
				[
					"user",
				],
				"neon_auth.user",
				[
					"id",
				],
				(constraint) => constraint.onDelete("cascade"),
			)
			.execute();
		await db.schema
			.createIndex("rate_limit_[expiresAt]_idx")
			.on("rate_limit")
			.column("expiresAt")
			.execute();
	},
};
