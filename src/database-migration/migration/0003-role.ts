import type { Migration } from "kysely/migration";

export const RoleMigration: Migration = {
	async up(db) {
		await db.schema
			.createTable("role")
			.addColumn("id", "text", (column) => column.primaryKey())
			.execute();
		await db.schema
			.createTable("user_role")
			.addColumn("user", "uuid", (column) => column.notNull())
			.addColumn("role", "text", (column) => column.notNull())
			.addPrimaryKeyConstraint("user_role_[user-role]_pk", [
				"user",
				"role",
			])
			.addForeignKeyConstraint(
				"user_role_[user]_fk",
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
				"user_role_[role]_fk",
				[
					"role",
				],
				"role",
				[
					"id",
				],
			)
			.execute();
		await db.schema
			.createIndex("user_role_[role]_idx")
			.on("user_role")
			.column("role")
			.execute();
	},
};
