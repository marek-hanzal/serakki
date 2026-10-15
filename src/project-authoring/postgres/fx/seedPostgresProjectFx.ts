import { Clock, Effect } from "effect";
import type { PoolClient } from "pg";
import type { PostgresProjectStateSchema } from "~/project-authoring/postgres/schema/PostgresProjectStateSchema";
import { createMemoryProjectRepositoryFx } from "~/project-authoring/memory/fx/createMemoryProjectRepositoryFx";
import { serializePostgresProjectStateFn } from "~/project-authoring/postgres/fn/serializePostgresProjectStateFn";
import { writePostgresProjectResourceUrlsFx } from "~/project-authoring/postgres/fx/writePostgresProjectResourceUrlsFx";
import { readProjectDescriptorFn } from "~/project-authoring/fn/readProjectDescriptorFn";

/** The caller owns the project transaction; durable seed markers also remember intentional deletion. */
export const seedPostgresProjectFx = Effect.fn("seedPostgresProjectFx")(function* (
	client: PoolClient,
	seed: PostgresProjectStateSchema.Seed,
) {
	const inserted = yield* Effect.tryPromise(() =>
		client.query(
			"INSERT INTO serakki_project_seeds (project_id) VALUES ($1) ON CONFLICT DO NOTHING RETURNING project_id",
			[
				JSON.stringify(seed.project.projectId),
			],
		),
	);
	if (inserted.rowCount === 0) return;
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
		client.query(
			"INSERT INTO serakki_projects (project_id, state, descriptor) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING RETURNING project_id",
			[
				JSON.stringify(seed.project.projectId),
				JSON.stringify(state),
				JSON.stringify(readProjectDescriptorFn(project)),
			],
		),
	);
	if (created.rowCount !== 0)
		yield* writePostgresProjectResourceUrlsFx({
			client,
			projectId: project.projectId,
			locations: seed.resources,
		});
});
