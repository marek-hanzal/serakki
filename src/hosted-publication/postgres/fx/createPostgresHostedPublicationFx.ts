import { Effect } from "effect";
import type { Kysely } from "kysely";
import type { Database } from "~/database/type/Database";
import { z } from "zod";
import { HostedPublicationSchema } from "~/hosted-publication/schema/HostedPublicationSchema";
import { seedPostgresProjectFx } from "~/project-authoring/postgres/fx/seedPostgresProjectFx";
import { withPostgresProjectTransactionFx } from "~/project-authoring/postgres/fx/withPostgresProjectTransactionFx";
import { IdSchema } from "~/game-value/schema/IdSchema";

const gameSchema = HostedPublicationSchema.shape.games.element;
const descriptorsSchema = gameSchema.shape.descriptor.array();

/** Publication admission and initial project seeding settle together after all referenced assets exist. */
export const createPostgresHostedPublicationFx = Effect.fn("createPostgresHostedPublicationFx")(
	function* (database: Kysely<Database>) {
		return {
			listGamesFx: Effect.tryPromise(async () => {
				const row = await database
					.selectFrom("publication")
					.select("descriptors")
					.where("id", "=", true)
					.executeTakeFirst();
				return row === undefined
					? []
					: descriptorsSchema.parse(JSON.parse(row.descriptors));
			}),
			readGameFx: (packageId: string) =>
				Effect.tryPromise(async () => {
					const id = IdSchema.parse(packageId);
					const row = await database
						.selectFrom("game")
						.select("payload")
						.where("id", "=", JSON.stringify(id))
						.executeTakeFirst();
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
					database,
					operation: "create-project",
					runFx: (transaction) =>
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
								yield* seedPostgresProjectFx(transaction, seed);
							yield* Effect.tryPromise(() =>
								transaction.deleteFrom("game").execute(),
							);
							if (publication.games.length > 0)
								yield* Effect.tryPromise(() =>
									transaction
										.insertInto("game")
										.values(
											publication.games.map((game) => ({
												id: JSON.stringify(game.descriptor.packageId),
												payload: JSON.stringify(game),
											})),
										)
										.execute(),
								);
							// Persist validated wire input: parsed project configs contain Maps owned by the client domain.
							const values = {
								id: true,
								hash: admittedHash,
								payload: JSON.stringify(candidate),
								descriptors: JSON.stringify(
									publication.games.map(({ descriptor }) => descriptor),
								),
							};
							yield* Effect.tryPromise(() =>
								transaction
									.insertInto("publication")
									.values(values)
									.onConflict((conflict) =>
										conflict.column("id").doUpdateSet(values),
									)
									.execute(),
							);
						}),
				}),
		};
	},
);
