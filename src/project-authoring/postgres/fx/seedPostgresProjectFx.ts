import { Clock, Effect } from "effect";
import type { Transaction } from "kysely";
import type { Database } from "~/database/type/Database";
import type { PostgresProjectStateSchema } from "~/project-authoring/postgres/schema/PostgresProjectStateSchema";
import { createMemoryProjectRepositoryFx } from "~/project-authoring/memory/fx/createMemoryProjectRepositoryFx";
import { serializePostgresProjectStateFn } from "~/project-authoring/postgres/fn/serializePostgresProjectStateFn";
import { writePostgresProjectResourceUrlsFx } from "~/project-authoring/postgres/fx/writePostgresProjectResourceUrlsFx";
import { readProjectDescriptorFn } from "~/project-authoring/fn/readProjectDescriptorFn";

/** The caller owns the project transaction; durable seed markers also remember intentional deletion. */
export const seedPostgresProjectFx = Effect.fn("seedPostgresProjectFx")(function* (
	transaction: Transaction<Database>,
	seed: PostgresProjectStateSchema.Seed,
) {
	const inserted = yield* Effect.tryPromise(() =>
		transaction
			.insertInto("project_seed")
			.values({
				projectId: JSON.stringify(seed.project.projectId),
			})
			.onConflict((conflict) => conflict.doNothing())
			.returning("projectId")
			.executeTakeFirst(),
	);
	if (inserted === undefined) return;
	const nowMs = yield* Clock.currentTimeMillis;
	const project = {
		...seed.project,
		createdAtMs: nowMs,
		updatedAtMs: nowMs,
	};
	yield* createMemoryProjectRepositoryFx({
		projects: [
			project,
		],
		notes: seed.notes,
		resources: seed.resources.map(({ uid, version, url }) => ({
			identity: {
				projectId: seed.project.projectId,
				resourceUid: uid,
				version,
			},
			source: {
				url,
			},
		})),
	});
	const state = serializePostgresProjectStateFn({
		project,
		notes: seed.notes,
		locations: seed.resources,
	});
	const created = yield* Effect.tryPromise(() =>
		transaction
			.insertInto("project")
			.values({
				id: JSON.stringify(seed.project.projectId),
				state: JSON.stringify(state),
				descriptor: JSON.stringify(readProjectDescriptorFn(project)),
			})
			.onConflict((conflict) => conflict.doNothing())
			.returning("id")
			.executeTakeFirst(),
	);
	if (created !== undefined)
		yield* writePostgresProjectResourceUrlsFx({
			transaction,
			projectId: project.projectId,
			locations: seed.resources,
		});
});
