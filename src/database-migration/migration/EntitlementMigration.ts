import type { Migration } from "kysely/migration";
import { sql } from "kysely";

export const EntitlementMigration: Migration = {
	async up(db) {
		await db.schema
			.createTable("product")
			.addColumn("user", "uuid", (c) => c.notNull())
			.addColumn("customer", "text", (c) => c.notNull())
			.addColumn("id", "text", (c) => c.notNull())
			.addColumn("code", "text", (c) => c.notNull())
			.addPrimaryKeyConstraint("product_[user,customer,id]_pk", [
				"user",
				"customer",
				"id",
			])
			.addCheckConstraint("product_[id]_check", sql`length(btrim(id)) > 0`)
			.addCheckConstraint("product_[code]_check", sql`length(btrim(code)) > 0`)
			.addForeignKeyConstraint(
				"product_[user,customer]_fk",
				[
					"user",
					"customer",
				],
				"stripe",
				[
					"user",
					"customer",
				],
				(c) => c.onDelete("cascade"),
			)
			.execute();
		await db.schema
			.createTable("entitlement")
			.addColumn("user", "uuid", (c) => c.notNull())
			.addColumn("customer", "text", (c) => c.notNull())
			.addColumn("product", "text", (c) => c.notNull())
			.addColumn("feature", "text", (c) => c.notNull())
			.addPrimaryKeyConstraint("entitlement_[user,customer,product,feature]_pk", [
				"user",
				"customer",
				"product",
				"feature",
			])
			.addCheckConstraint("entitlement_[feature]_check", sql`length(btrim(feature)) > 0`)
			.addForeignKeyConstraint(
				"entitlement_[user,customer,product]_fk",
				[
					"user",
					"customer",
					"product",
				],
				"product",
				[
					"user",
					"customer",
					"id",
				],
				(c) => c.onDelete("cascade"),
			)
			.execute();
		await db.schema
			.createIndex("product_[customer]_idx")
			.on("product")
			.column("customer")
			.execute();
		await db.schema
			.createIndex("entitlement_[customer]_idx")
			.on("entitlement")
			.column("customer")
			.execute();
	},
};
