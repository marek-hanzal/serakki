import { Clock, Effect } from "effect";
import type { Kysely } from "kysely";
import type { Database } from "~/database/type/Database";
import type { IdSchema } from "~/game-value/schema/IdSchema";
import { readLicenseStatusFn } from "../fn/readLicenseStatusFn";
import { readUserLicenseGrantsFx } from "./readUserLicenseGrantsFx";

/** PostgreSQL is authoritative; active grants include their start and exclude their end. */
export const readUserLicensesFx = Effect.fn("readUserLicensesFx")(function* ({
	database,
	user,
}: readUserLicensesFx.Props) {
	const grants = yield* readUserLicenseGrantsFx({
		database,
		user,
	});
	const now = yield* Clock.currentTimeMillis;
	return grants
		.filter((grant) => readLicenseStatusFn(grant, now) === "active")
		.map((grant) => grant.license);
});

export namespace readUserLicensesFx {
	export interface Props {
		readonly database: Kysely<Database>;
		readonly user: IdSchema.Type;
	}
}
