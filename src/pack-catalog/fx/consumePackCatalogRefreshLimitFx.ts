import { Effect } from "effect";
import { sql, type Kysely } from "kysely";
import { type Database } from "~/database/type/Database";
import { PackCatalogError } from "~/pack-catalog/error/PackCatalogError";
import { packCatalogRefreshIntervalSeconds } from "~/pack-catalog/constant/packCatalogRefreshIntervalSeconds";
/** One fixed pre-auth budget is shared by all callers and API instances; rejection never extends it. */
export const consumePackCatalogRefreshLimitFx = (database: Kysely<Database>) =>
	Effect.tryPromise({
		try: async () => {
			const { rows } = await sql<{
				count: number;
			}>`
				INSERT INTO auth.rate (id, key, count, "lastRequest")
				VALUES (gen_random_uuid(), 'catalog/refresh', 1, floor(extract(epoch FROM statement_timestamp()) * 1000)::bigint)
				ON CONFLICT (key) DO UPDATE SET count = 1, "lastRequest" = EXCLUDED."lastRequest"
				WHERE auth.rate."lastRequest" <= EXCLUDED."lastRequest" - ${packCatalogRefreshIntervalSeconds * 1000}
				RETURNING count
			`.execute(database);
			return rows.length > 0;
		},
		catch: (cause) =>
			new PackCatalogError({
				url: "/api/catalog/refresh",
				reason: "unavailable",
				message: "Catalog refresh rate limit is unavailable.",
				cause,
			}),
	});
