import { Effect } from "effect";
import type { PoolClient } from "pg";
import type { PostgresProjectStateSchema } from "~/project-authoring/postgres/schema/PostgresProjectStateSchema";

/** The owning project transaction publishes only changed URL projections; foreign keys own rename/deletion. */
export const writePostgresProjectResourceUrlsFx = Effect.fn("writePostgresProjectResourceUrlsFx")(
	function* ({
		client,
		projectId,
		locations,
		previousLocations = [],
	}: {
		readonly client: PoolClient;
		readonly projectId: string;
		readonly locations: readonly PostgresProjectStateSchema.Location[];
		readonly previousLocations?: readonly PostgresProjectStateSchema.Location[];
	}) {
		const previousByUid = new Map(
			previousLocations.map((location) => [
				location.uid,
				location,
			]),
		);
		const currentUids = new Set(locations.map(({ uid }) => uid));
		const removed = previousLocations.filter(({ uid }) => !currentUids.has(uid));
		const changed = locations.filter(({ uid, version, url }) => {
			const previous = previousByUid.get(uid);
			return previous === undefined || previous.version !== version || previous.url !== url;
		});
		if (removed.length > 0)
			yield* Effect.tryPromise(() =>
				client.query(
					"DELETE FROM serakki_project_resource_urls WHERE project_id = $1 AND resource_uid = ANY($2::text[])",
					[
						JSON.stringify(projectId),
						removed.map(({ uid }) => JSON.stringify(uid)),
					],
				),
			);
		if (changed.length > 0)
			yield* Effect.tryPromise(() =>
				client.query(
					"INSERT INTO serakki_project_resource_urls (project_id,resource_uid,version,url) SELECT $1, resource_uid, version, url FROM unnest($2::text[],$3::text[],$4::text[]) AS resource(resource_uid,version,url) ON CONFLICT (project_id,resource_uid) DO UPDATE SET version = EXCLUDED.version, url = EXCLUDED.url",
					[
						JSON.stringify(projectId),
						changed.map(({ uid }) => JSON.stringify(uid)),
						changed.map(({ version }) => JSON.stringify(version)),
						changed.map(({ url }) => JSON.stringify(url)),
					],
				),
			);
	},
);
