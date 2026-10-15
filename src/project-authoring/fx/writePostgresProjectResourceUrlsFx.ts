import type { PostgresProjectResourceLocationSchema } from "~/project-authoring/schema/PostgresProjectResourceLocationSchema";
import { Effect } from "effect";
import type { Transaction } from "kysely";
import type { Database } from "~/database/type/Database";

/** The owning project transaction publishes only changed URL projections; foreign keys own rename/deletion. */
export const writePostgresProjectResourceUrlsFx = Effect.fn("writePostgresProjectResourceUrlsFx")(
	function* ({
		transaction,
		projectId,
		locations,
		previousLocations = [],
	}: {
		readonly transaction: Transaction<Database>;
		readonly projectId: string;
		readonly locations: readonly PostgresProjectResourceLocationSchema.Type[];
		readonly previousLocations?: readonly PostgresProjectResourceLocationSchema.Type[];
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
				transaction
					.deleteFrom("project_resource")
					.where("projectId", "=", JSON.stringify(projectId))
					.where(
						"resourceId",
						"in",
						removed.map(({ uid }) => JSON.stringify(uid)),
					)
					.execute(),
			);
		if (changed.length > 0)
			yield* Effect.tryPromise(() =>
				transaction
					.insertInto("project_resource")
					.values(
						changed.map(({ uid, version, url }) => ({
							projectId: JSON.stringify(projectId),
							resourceId: JSON.stringify(uid),
							version: JSON.stringify(version),
							url: JSON.stringify(url),
						})),
					)
					.onConflict((conflict) =>
						conflict
							.columns([
								"projectId",
								"resourceId",
							])
							.doUpdateSet((expression) => ({
								version: expression.ref("excluded.version"),
								url: expression.ref("excluded.url"),
							})),
					)
					.execute(),
			);
	},
);
