import { Effect } from "effect";
import type { Kysely } from "kysely";
import type { Database } from "~/database/type/Database";
import type { IdSchema } from "~/game-value/schema/IdSchema";
import { LicenseError } from "../error/LicenseError";
import { LicenseGrantSchema } from "../schema/LicenseGrantSchema";
import type { UserLicenseSchema } from "../schema/UserLicenseSchema";

/** Every call reads all exact-user windows from PostgreSQL, including future and expired grants. */
export const readUserLicenseGrantsFx = Effect.fn("readUserLicenseGrantsFx")(
	({ database, user }: readUserLicenseGrantsFx.Props) =>
		Effect.tryPromise({
			try: async (): Promise<UserLicenseSchema.Type[]> => {
				const rows = await database
					.selectFrom("user_license")
					.select([
						"license",
						"from",
						"to",
					])
					.where("user", "=", user)
					.orderBy("license")
					.execute();
				return rows.map((row) => {
					const { license, from, to } = LicenseGrantSchema.parse({
						...row,
						user,
						license: JSON.parse(row.license),
					});
					return {
						license,
						from,
						to,
					};
				});
			},
			catch: (cause) =>
				new LicenseError({
					message: "License read failed.",
					cause,
				}),
		}),
);

export namespace readUserLicenseGrantsFx {
	export interface Props {
		readonly database: Kysely<Database>;
		readonly user: IdSchema.Type;
	}
}
