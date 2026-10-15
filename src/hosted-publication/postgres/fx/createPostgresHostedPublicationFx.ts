import { Effect } from "effect";
import type { Pool } from "pg";
import { z } from "zod";
import { HostedPublicationSchema } from "~/hosted-publication/schema/HostedPublicationSchema";
import { seedPostgresProjectFx } from "~/project-authoring/postgres/fx/seedPostgresProjectFx";
import { withPostgresProjectTransactionFx } from "~/project-authoring/postgres/fx/withPostgresProjectTransactionFx";
import { IdSchema } from "~/game-value/schema/IdSchema";

const gameSchema = HostedPublicationSchema.shape.games.element;
const descriptorsSchema = gameSchema.shape.descriptor.array();

/** Publication admission and initial project seeding settle together after all referenced assets exist. */
export const createPostgresHostedPublicationFx = Effect.fn("createPostgresHostedPublicationFx")(
	function* (pool: Pool) {
		yield* withPostgresProjectTransactionFx({
			pool,
			operation: "create-project",
			runFx: (client) =>
				Effect.tryPromise(() =>
					client.query(
						`CREATE TABLE IF NOT EXISTS serakki_active_publication (singleton boolean PRIMARY KEY CHECK(singleton), hash text NOT NULL, publication text NOT NULL, descriptors text NOT NULL);
						CREATE TABLE IF NOT EXISTS serakki_published_games (package_id text PRIMARY KEY, payload text NOT NULL);`,
					),
				),
		});
		return {
			listGamesFx: Effect.tryPromise(async () => {
				const result = await pool.query<{
					descriptors: string;
				}>("SELECT descriptors FROM serakki_active_publication WHERE singleton = true");
				const row = result.rows[0];
				return row === undefined
					? []
					: descriptorsSchema.parse(JSON.parse(row.descriptors));
			}),
			readGameFx: (packageId: string) =>
				Effect.tryPromise(async () => {
					const id = IdSchema.parse(packageId);
					const result = await pool.query<{
						payload: string;
					}>("SELECT payload FROM serakki_published_games WHERE package_id = $1", [
						JSON.stringify(id),
					]);
					const row = result.rows[0];
					if (row === undefined) return [];
					const game = gameSchema.parse(JSON.parse(row.payload));
					if (game.descriptor.packageId !== id || game.config.meta.id !== id)
						throw new Error("Published game identity differs from its database key.");
					return [
						{
							...game.descriptor,
							config: game.config,
							resources: game.resources,
						},
					];
				}),
			activateFx: (candidate: unknown, hash: string) =>
				withPostgresProjectTransactionFx({
					pool,
					operation: "create-project",
					runFx: (client) =>
						Effect.gen(function* () {
							const admittedHash = yield* Effect.try(() =>
								z
									.string()
									.regex(/^[a-f0-9]{64}$/)
									.parse(hash),
							);
							const publication = yield* Effect.try(() =>
								HostedPublicationSchema.parse(candidate),
							);
							for (const seed of publication.projects)
								yield* seedPostgresProjectFx(client, seed);
							yield* Effect.tryPromise(() =>
								client.query("DELETE FROM serakki_published_games"),
							);
							if (publication.games.length > 0)
								yield* Effect.tryPromise(() =>
									client.query(
										"INSERT INTO serakki_published_games (package_id,payload) SELECT package_id,payload FROM unnest($1::text[],$2::text[]) AS game(package_id,payload)",
										[
											publication.games.map(({ descriptor }) =>
												JSON.stringify(descriptor.packageId),
											),
											publication.games.map((game) => JSON.stringify(game)),
										],
									),
								);
							// Persist the validated wire input: parsed project configs contain Maps owned by the client domain.
							yield* Effect.tryPromise(() =>
								client.query(
									"INSERT INTO serakki_active_publication (singleton,hash,publication,descriptors) VALUES (true,$1,$2,$3) ON CONFLICT (singleton) DO UPDATE SET hash = EXCLUDED.hash, publication = EXCLUDED.publication, descriptors = EXCLUDED.descriptors",
									[
										admittedHash,
										JSON.stringify(candidate),
										JSON.stringify(
											publication.games.map(({ descriptor }) => descriptor),
										),
									],
								),
							);
						}),
				}),
		};
	},
);
