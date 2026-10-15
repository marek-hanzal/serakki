import { Effect } from "effect";
import type { Kysely } from "kysely";
import type { Database } from "~/database/type/Database";
import type { GameIncidentWriteSchema } from "../schema/GameIncidentWriteSchema";

/** The latest complete report replaces metadata and opaque save bytes in one row. */
export const writePostgresGameIncidentFx = Effect.fn("writePostgresGameIncidentFx")(
	({
		database,
		incident: { saveBytes, ...metadata },
	}: {
		readonly database: Kysely<Database>;
		readonly incident: GameIncidentWriteSchema.Type;
	}) =>
		Effect.tryPromise(async () => {
			const values = {
				id: "latest",
				metadata: JSON.stringify(metadata),
				bytes: Buffer.from(saveBytes),
			};
			await database
				.insertInto("incident")
				.values(values)
				.onConflict((conflict) => conflict.column("id").doUpdateSet(values))
				.execute();
		}),
);
