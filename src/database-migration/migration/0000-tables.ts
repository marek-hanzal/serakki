import { sql } from "kysely";
import type { Migration } from "kysely/migration";

/** Frozen initial SQL shape; portable project/save payloads retain their domain contracts. */
export const TablesMigration: Migration = {
	async up(db) {
		await db.schema
			.createTable("project")
			.addColumn("id", "text", (column) => column.primaryKey())
			.addColumn("state", "text", (column) => column.notNull())
			.addColumn("descriptor", "text", (column) => column.notNull())
			.execute();
		await db.schema
			.createTable("project_seed")
			.addColumn("projectId", "text", (column) => column.primaryKey())
			.execute();
		await db.schema
			.createTable("project_resource")
			.addColumn("projectId", "text", (column) => column.notNull())
			.addColumn("resourceId", "text", (column) => column.notNull())
			.addColumn("version", "text", (column) => column.notNull())
			.addColumn("url", "text", (column) => column.notNull())
			.addPrimaryKeyConstraint("project_resource_[projectId-resourceId]_pk", [
				"projectId",
				"resourceId",
			])
			.addForeignKeyConstraint(
				"project_resource_[projectId]_fk",
				[
					"projectId",
				],
				"project",
				[
					"id",
				],
				(constraint) => constraint.onUpdate("cascade").onDelete("cascade"),
			)
			.execute();
		await db.schema
			.createTable("publication")
			.addColumn("id", "boolean", (column) => column.primaryKey())
			.addColumn("hash", "text", (column) => column.notNull())
			.addColumn("payload", "text", (column) => column.notNull())
			.addColumn("descriptors", "text", (column) => column.notNull())
			.addCheckConstraint("publication_[id]_check", sql`id = true`)
			.execute();
		await db.schema
			.createTable("game")
			.addColumn("id", "text", (column) => column.primaryKey())
			.addColumn("payload", "text", (column) => column.notNull())
			.execute();
		await db.schema
			.createTable("save_package")
			.addColumn("id", "text", (column) => column.primaryKey())
			.execute();
		await db.schema
			.createTable("save")
			.addColumn("packageId", "text", (column) => column.notNull())
			.addColumn("slot", "text", (column) => column.notNull())
			.addColumn("savedAt", "bigint", (column) => column.notNull())
			.addColumn("bytes", "bytea", (column) => column.notNull())
			.addPrimaryKeyConstraint("save_[packageId-slot]_pk", [
				"packageId",
				"slot",
			])
			.addForeignKeyConstraint(
				"save_[packageId]_fk",
				[
					"packageId",
				],
				"save_package",
				[
					"id",
				],
			)
			.execute();
		await db.schema
			.createTable("preference")
			.addColumn("id", "text", (column) => column.primaryKey())
			.addColumn("value", "text", (column) => column.notNull())
			.execute();
		await db.schema
			.createTable("incident")
			.addColumn("id", "text", (column) => column.primaryKey())
			.addColumn("metadata", "text", (column) => column.notNull())
			.addColumn("bytes", "bytea", (column) => column.notNull())
			.execute();
	},
};
