import { Effect } from "effect";
import type { Kysely } from "kysely";
import type { Database } from "~/database/type/Database";
import { z } from "zod";
import { HostedPublicationSchema } from "~/hosted-publication/schema/HostedPublicationSchema";
import { seedPostgresProjectFx } from "~/project-authoring/postgres/fx/seedPostgresProjectFx";
import { withPostgresProjectTransactionFx } from "~/project-authoring/postgres/fx/withPostgresProjectTransactionFx";
import { IdSchema } from "~/game-value/schema/IdSchema";
import { readGamePackFx } from "~/game-pack/fx/readGamePackFx";

const gameSchema = HostedPublicationSchema.shape.games.element;
const descriptorsSchema = gameSchema.shape.descriptor.array();

/** Publication admission and initial project seeding settle together after all referenced assets exist. */
export const createPostgresHostedPublicationFx = Effect.fn("createPostgresHostedPublicationFx")(
	function* (database: Kysely<Database>, fetchFn: typeof fetch = fetch) {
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
				Effect.gen(function* () {
					const id = yield* Effect.try(() => IdSchema.parse(packageId));
					const row = yield* Effect.tryPromise(() =>
						database
							.selectFrom("game")
							.select("payload")
							.where("id", "=", JSON.stringify(id))
							.executeTakeFirst(),
					);
					if (row === undefined) return [];
					const game = yield* Effect.try(() => gameSchema.parse(JSON.parse(row.payload)));
					if (game.descriptor.packageId !== id)
						return yield* Effect.fail(
							new Error("Published game identity differs from its database key."),
						);
					const pack = yield* readGamePackFx({
						url: game.packUrl,
						expectedHash: game.descriptor.contentHash,
						expectedProjectId: id,
						fetchFn,
					});
					if (
						pack.config.meta.runtime !== game.descriptor.runtime ||
						pack.config.meta.title !== game.descriptor.title ||
						pack.version !== game.descriptor.version ||
						pack.serakki !== game.descriptor.serakki ||
						pack.projectRevision !== game.descriptor.projectRevision
					)
						return yield* Effect.fail(
							new Error("Published game metadata differs from its immutable pack."),
						);
					return [
						{
							...game.descriptor,
							config: pack.config,
							resources: pack.resources.map(({ uid, type, url }) => ({
								uid,
								type,
								url,
							})),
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
