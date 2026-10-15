import { Effect } from "effect";
import type { Kysely } from "kysely";
import type { Database } from "~/database/type/Database";
import { IdSchema } from "~/game-value/schema/IdSchema";
import { RoleError } from "../error/RoleError";

/** Reads current explicit memberships; no row implies no role, including for the first account. */
export const readUserRolesFx = Effect.fn("readUserRolesFx")(
	({ database, user }: readUserRolesFx.Props) =>
		Effect.tryPromise({
			try: async () => {
				const rows = await database
					.selectFrom("user_role")
					.select("role")
					.where("user", "=", user)
					.orderBy("role")
					.execute();
				return rows.map((row) => IdSchema.parse(JSON.parse(row.role)));
			},
			catch: (cause) =>
				new RoleError({
					message: "Role read failed.",
					cause,
				}),
		}),
);

export namespace readUserRolesFx {
	export interface Props {
		readonly database: Kysely<Database>;
		readonly user: IdSchema.Type;
	}
}
