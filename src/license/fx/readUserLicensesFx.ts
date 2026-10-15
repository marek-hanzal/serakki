import { Clock, Effect } from "effect";
import type { Kysely } from "kysely";
import type { Database } from "~/database/type/Database";
import { IdSchema } from "~/game-value/schema/IdSchema";
import { LicenseError } from "../error/LicenseError";

/** PostgreSQL is authoritative; active grants include their start and exclude their end. */
export const readUserLicensesFx = Effect.fn("readUserLicensesFx")(function* ({
	database,
	user,
}: readUserLicensesFx.Props) {
	const now = new Date(yield* Clock.currentTimeMillis);
	return yield* Effect.tryPromise({
		try: async () => {
			const rows = await database
				.selectFrom("user_license")
				.select("license")
				.where("user", "=", user)
				.where((expressionFn) =>
					expressionFn.or([
						expressionFn("from", "is", null),
						expressionFn("from", "<=", now),
					]),
				)
				.where((expressionFn) =>
					expressionFn.or([
						expressionFn("to", "is", null),
						expressionFn("to", ">", now),
					]),
				)
				.orderBy("license")
				.execute();
			return rows.map((row) => IdSchema.parse(JSON.parse(row.license)));
		},
		catch: (cause) =>
			new LicenseError({
				message: "License read failed.",
				cause,
			}),
	});
});

export namespace readUserLicensesFx {
	export interface Props {
		readonly database: Kysely<Database>;
		readonly user: IdSchema.Type;
	}
}
