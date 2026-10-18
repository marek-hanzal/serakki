import type { Migration } from "kysely/migration";
import { sql } from "kysely";
import { LicenseStateSchema } from "~/stripe/schema/LicenseStateSchema";

export const StripeLicenseMigration: Migration = {
	async up(db) {
		await db.schema
			.createTable("stripe_license")
			.addColumn("customer", "text", (column) => column.notNull())
			.addColumn("product", "text", (column) => column.notNull())
			.addColumn("license", "text", (column) => column.notNull())
			.addColumn("at", "timestamptz", (column) =>
				column.notNull().defaultTo(sql`clock_timestamp()`),
			)
			.addColumn("state", "text", (column) => column.notNull())
			.addPrimaryKeyConstraint("stripe_license_[customer,product,at]_pk", [
				"customer",
				"product",
				"at",
			])
			.addCheckConstraint("stripe_license_[license]_check", sql`length(btrim(license)) > 0`)
			.addCheckConstraint(
				"stripe_license_[state]_check",
				sql`state in (${sql.join(LicenseStateSchema.options.map((state) => sql.lit(state)))})`,
			)
			.addForeignKeyConstraint(
				"stripe_license_[customer]_fk",
				[
					"customer",
				],
				"stripe",
				[
					"customer",
				],
				(constraint) => constraint.onDelete("cascade"),
			)
			.execute();
	},
};
