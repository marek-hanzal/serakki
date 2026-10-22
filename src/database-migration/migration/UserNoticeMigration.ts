import { sql } from "kysely";
import type { Migration } from "kysely/migration";

export const UserNoticeMigration: Migration = {
	async up(db) {
		await db.schema
			.createTable("user_notice")
			.addColumn("user", "uuid", (column) => column.notNull())
			.addColumn("document", "text", (column) => column.notNull())
			.addColumn("sha256", "text", (column) => column.notNull())
			.addColumn("at", "timestamptz")
			.addPrimaryKeyConstraint("user_notice_[user,document]_pk", [
				"user",
				"document",
			])
			.addCheckConstraint("user_notice_[sha256]_check", sql`sha256 ~ '^[a-f0-9]{64}$'`)
			.addForeignKeyConstraint(
				"user_notice_[user]_fk",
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
