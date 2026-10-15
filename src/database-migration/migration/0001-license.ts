import { sql } from "kysely";
import type { Migration } from "kysely/migration";

export const LicenseMigration: Migration = {
	async up(db) {
		await db.schema
			.createTable("license")
			.addColumn("id", "text", (column) => column.primaryKey())
			.execute();
		await db.schema
			.createTable("user_license")
			.addColumn("user", "uuid", (column) => column.notNull())
			.addColumn("license", "text", (column) => column.notNull())
			.addColumn("from", "timestamptz")
			.addColumn("to", "timestamptz")
			.addPrimaryKeyConstraint("user_license_[user-license]_pk", [
				"user",
				"license",
			])
			.addForeignKeyConstraint(
				"user_license_[user]_fk",
				[
					"user",
				],
				"neon_auth.user",
				[
					"id",
				],
				(constraint) => constraint.onDelete("cascade"),
			)
			.addForeignKeyConstraint(
				"user_license_[license]_fk",
				[
					"license",
				],
				"license",
				[
					"id",
				],
			)
			.addCheckConstraint(
				"user_license_[from-to]_check",
				sql`"from" IS NULL OR "to" IS NULL OR "from" < "to"`,
			)
			.execute();
		await db.schema
			.createIndex("user_license_[license]_idx")
			.on("user_license")
			.column("license")
			.execute();
	},
};
