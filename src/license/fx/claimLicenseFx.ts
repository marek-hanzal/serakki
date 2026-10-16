import { Effect } from "effect";
import type { Kysely } from "kysely";
import type { Database } from "~/database/type/Database";
import type { IdSchema } from "~/game-value/schema/IdSchema";
import type { LicenseClaimSchema } from "../schema/LicenseClaimSchema";
import { LicenseError } from "../error/LicenseError";

/** Claiming is insert-only: an existing grant's dates and concurrent claims stay authoritative. */
export const claimLicenseFx = Effect.fn("claimLicenseFx")(
	({
		database,
		user,
		license,
	}: {
		readonly database: Kysely<Database>;
		readonly user: IdSchema.Type;
		readonly license: IdSchema.Type;
	}) =>
		Effect.tryPromise({
			try: (): Promise<LicenseClaimSchema.Type> =>
				database.transaction().execute(async (transaction) => {
					const identity = JSON.stringify(license);
					const resource = await transaction
						.selectFrom("license")
						.select("id")
						.where("id", "=", identity)
						.executeTakeFirst();
					if (resource === undefined)
						return {
							license,
							status: "missing",
						};
					const inserted = await transaction
						.insertInto("user_license")
						.values({
							user,
							license: identity,
							from: null,
							to: null,
						})
						.onConflict((conflict) =>
							conflict
								.columns([
									"user",
									"license",
								])
								.doNothing(),
						)
						.returning("license")
						.executeTakeFirst();
					return {
						license,
						status: inserted === undefined ? "owned" : "added",
					};
				}),
			catch: (cause) =>
				new LicenseError({
					message: "License claim failed.",
					cause,
				}),
		}),
);
