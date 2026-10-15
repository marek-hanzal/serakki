import { Effect } from "effect";
import type { Kysely } from "kysely";
import type { Database } from "~/database/type/Database";
import { RoleError } from "../error/RoleError";
import { RoleGrantSchema } from "../schema/RoleGrantSchema";

/** Adds one explicit membership; retries retain existing roles and create no duplicate grant. */
export const assignRoleFx = Effect.fn("assignRoleFx")(({ database, grant }: assignRoleFx.Props) =>
	Effect.tryPromise({
		try: async () => {
			const parsed = RoleGrantSchema.parse(grant);
			await database
				.insertInto("user_role")
				.values({
					user: parsed.user,
					role: JSON.stringify(parsed.role),
				})
				.onConflict((conflict) =>
					conflict
						.columns([
							"user",
							"role",
						])
						.doNothing(),
				)
				.execute();
		},
		catch: (cause) =>
			new RoleError({
				message: "Role assignment failed.",
				cause,
			}),
	}),
);

export namespace assignRoleFx {
	export interface Props {
		readonly database: Kysely<Database>;
		readonly grant: RoleGrantSchema.Type;
	}
}
