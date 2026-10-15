import { Effect } from "effect";
import type { Pool } from "pg";
import { withPostgresProjectTransactionFx } from "~/project-authoring/postgres/fx/withPostgresProjectTransactionFx";

/** Concurrent Function cold starts serialize PostgreSQL catalog changes before exposing capabilities. */
export const initializeHostedStorageFx = (pool: Pool) =>
	withPostgresProjectTransactionFx({
		pool,
		operation: "await-idle",
		runFx: (client) =>
			Effect.tryPromise(() =>
				client.query(`
	CREATE TABLE IF NOT EXISTS serakki_preferences (key text PRIMARY KEY, value text NOT NULL);
	CREATE TABLE IF NOT EXISTS serakki_incidents (package_id text PRIMARY KEY, metadata text NOT NULL, save_bytes bytea NOT NULL);
`),
			).pipe(Effect.asVoid),
	});
