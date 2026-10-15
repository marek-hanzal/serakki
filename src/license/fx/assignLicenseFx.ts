import { Effect } from "effect";
import type { Kysely } from "kysely";
import type { Database } from "~/database/type/Database";
import { LicenseError } from "../error/LicenseError";
import { LicenseGrantSchema } from "../schema/LicenseGrantSchema";

/** One assignment per user/resource; replacing it changes its complete time window. */
export const assignLicenseFx = Effect.fn("assignLicenseFx")(
	({ database, grant }: assignLicenseFx.Props) =>
		Effect.tryPromise({
			try: async () => {
				const parsed = LicenseGrantSchema.parse(grant);
				await database
					.insertInto("user_license")
					.values({
						...parsed,
						license: JSON.stringify(parsed.license),
					})
					.onConflict((conflict) =>
						conflict
							.columns([
								"user",
								"license",
							])
							.doUpdateSet({
								from: parsed.from,
								to: parsed.to,
							}),
					)
					.execute();
			},
			catch: (cause) =>
				new LicenseError({
					message: "License assignment failed.",
					cause,
				}),
		}),
);

export namespace assignLicenseFx {
	export interface Props {
		readonly database: Kysely<Database>;
		readonly grant: LicenseGrantSchema.Input;
	}
}
