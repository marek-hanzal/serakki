import { withPostgresProjectTransactionFx } from "~/project-authoring/postgres/fx/withPostgresProjectTransactionFx";
import { seedPostgresProjectFx } from "~/project-authoring/postgres/fx/seedPostgresProjectFx";
import { writePostgresProjectResourceUrlsFx } from "~/project-authoring/postgres/fx/writePostgresProjectResourceUrlsFx";
import { PostgresProjectStateSchema } from "~/project-authoring/postgres/schema/PostgresProjectStateSchema";
import { serializePostgresProjectStateFn } from "~/project-authoring/postgres/fn/serializePostgresProjectStateFn";
import { readProjectDescriptorFn } from "~/project-authoring/fn/readProjectDescriptorFn";
import { ProjectDescriptorSchema } from "~/project-authoring/schema/ProjectDescriptorSchema";
import { Effect } from "effect";
import type { Pool, PoolClient } from "pg";
import { z } from "zod";
import { createMemoryProjectRepositoryFx } from "~/project-authoring/memory/fx/createMemoryProjectRepositoryFx";
import {
	ProjectRepositoryError,
	type ProjectRepositoryOperation,
} from "~/project-authoring/error/ProjectRepositoryError";
import type { ProjectRepositoryService } from "~/project-authoring/service/ProjectRepository";
import type { ProjectDataApi } from "~/project-authoring/http/ProjectDataApi";
import { IdSchema } from "~/game-value/schema/IdSchema";
import type { ResourceSchema } from "~/game-config-resource/schema/ResourceSchema";

export namespace createPostgresProjectRepositoryFx {
	export interface Props {
		readonly pool: Pool;
		readonly publishResourceFx: (
			resource: ResourceSchema.Type,
		) => Effect.Effect<string, unknown>;
	}
	export interface Repository extends ProjectDataApi.Repository {
		readonly seedFx: (
			seed: PostgresProjectStateSchema.Seed,
		) => Effect.Effect<void, ProjectRepositoryError>;
		readonly readResourceLocationFx: (props: {
			readonly projectId: string;
			readonly resourceUid: string;
			readonly version: string;
		}) => Effect.Effect<string | null, ProjectRepositoryError>;
	}
}

const readFailureFn = (operation: ProjectRepositoryOperation, cause: unknown) =>
	cause instanceof ProjectRepositoryError
		? cause
		: new ProjectRepositoryError({
				operation,
				message: `PostgreSQL project operation failed: ${operation}.`,
				cause,
			});

/** PostgreSQL owns all accepted state; transaction-local canonical operations never escape as a store. */
export const createPostgresProjectRepositoryFx = Effect.fn("createPostgresProjectRepositoryFx")(
	function* ({ pool, publishResourceFx }: createPostgresProjectRepositoryFx.Props) {
		const queryFx = <Row extends Record<string, unknown>>(
			client: Pool | PoolClient,
			sql: string,
			values: unknown[] = [],
		) => Effect.tryPromise(() => client.query<Row>(sql, values));
		const transactionFx = <A>(
			operation: ProjectRepositoryOperation,
			runFx: (client: PoolClient) => Effect.Effect<A, unknown>,
		) =>
			withPostgresProjectTransactionFx({
				pool,
				operation,
				runFx,
			});

		yield* transactionFx("await-idle", (client) =>
			queryFx(
				client,
				`
		CREATE TABLE IF NOT EXISTS serakki_projects (project_id text PRIMARY KEY, state text NOT NULL, descriptor text NOT NULL);
		CREATE TABLE IF NOT EXISTS serakki_project_seeds (project_id text PRIMARY KEY);
		CREATE TABLE IF NOT EXISTS serakki_project_resource_urls (project_id text NOT NULL REFERENCES serakki_projects(project_id) ON UPDATE CASCADE ON DELETE CASCADE, resource_uid text NOT NULL, version text NOT NULL, url text NOT NULL, PRIMARY KEY(project_id,resource_uid));
	`,
			).pipe(Effect.asVoid),
		);

		const parseStateFx = (value: unknown) =>
			Effect.try(() => {
				if (typeof value !== "string")
					throw new Error("Stored project state must be JSON text.");
				return PostgresProjectStateSchema.parse(JSON.parse(value));
			});
		const readStateFx = (client: Pool | PoolClient, projectId: string, lock = false) =>
			Effect.gen(function* () {
				yield* Effect.try(() => IdSchema.parse(projectId));
				const result = yield* queryFx<{
					state: unknown;
				}>(
					client,
					`SELECT state FROM serakki_projects WHERE project_id = $1${lock ? " FOR UPDATE" : ""}`,
					[
						JSON.stringify(projectId),
					],
				);
				const row = result.rows[0];
				if (row === undefined) return null;
				const state = yield* parseStateFx(row.state);
				if (
					state.project.projectId !== projectId ||
					state.project.config.meta.id !== projectId
				)
					return yield* Effect.fail(
						new Error("Stored project identity does not match its database key."),
					);
				return state;
			});
		const writeStateFx = (
			client: PoolClient,
			previousId: string,
			state: PostgresProjectStateSchema.Type,
			previousLocations: readonly PostgresProjectStateSchema.Location[],
		) =>
			Effect.gen(function* () {
				yield* queryFx(
					client,
					"UPDATE serakki_projects SET project_id = $2, state = $3, descriptor = $4 WHERE project_id = $1",
					[
						JSON.stringify(previousId),
						JSON.stringify(state.project.projectId),
						JSON.stringify(serializePostgresProjectStateFn(state)),
						JSON.stringify(readProjectDescriptorFn(state.project)),
					],
				);
				yield* writePostgresProjectResourceUrlsFx({
					client,
					projectId: state.project.projectId,
					locations: state.locations,
					previousLocations,
				});
			});
		const createScratchFx = (state: PostgresProjectStateSchema.Type) =>
			createMemoryProjectRepositoryFx({
				projects: [
					state.project,
				],
				notes: state.notes,
				resources: state.locations.map(({ uid, version, url }) => ({
					identity: {
						projectId: state.project.projectId,
						resourceUid: uid,
						version,
					},
					source: {
						url,
					},
				})),
			});
		const mutateFx = <A>(
			operation: ProjectRepositoryOperation,
			projectId: string,
			runFx: (
				repository: ProjectRepositoryService,
			) => Effect.Effect<A, ProjectRepositoryError>,
		) =>
			transactionFx(operation, (client) =>
				Effect.gen(function* () {
					const state = yield* readStateFx(client, projectId, true);
					if (state === null)
						return yield* Effect.fail(
							new ProjectRepositoryError({
								operation,
								message: `Editor project ${projectId} does not exist.`,
							}),
						);
					const scratch = yield* createScratchFx(state);
					const result = yield* runFx(scratch);
					const candidates = yield* scratch.listProjectsFx;
					const candidate = candidates[0];
					if (candidate?.type !== "valid")
						return yield* Effect.fail(
							new Error(
								"A project mutation unexpectedly removed its canonical state.",
							),
						);
					const project = yield* scratch.readProjectFx(candidate.project.projectId);
					if (project === null)
						return yield* Effect.fail(
							new Error("A project mutation did not produce its canonical state."),
						);
					const notes = yield* scratch.listNotesFx(project.projectId);
					const locations = state.locations.filter(({ uid }) =>
						project.resources.some((resource) => resource.uid === uid),
					);
					yield* writeStateFx(
						client,
						projectId,
						{
							project,
							notes,
							locations,
						},
						state.locations,
					);
					return result;
				}),
			);
		const repository: createPostgresProjectRepositoryFx.Repository = {
			awaitIdleFx: transactionFx("await-idle", () => Effect.void),
			seedFx: (seed) =>
				transactionFx("create-project", (client) => seedPostgresProjectFx(client, seed)),
			createProjectFx: (props) =>
				transactionFx("create-project", (client) =>
					Effect.gen(function* () {
						const scratch = yield* createMemoryProjectRepositoryFx({
							projects: [],
						});
						const project = yield* scratch.createProjectFx(props);
						const locations = yield* Effect.forEach(
							scratch.readResourcesFn(),
							({ identity, source }) =>
								Effect.gen(function* () {
									if (!("resource" in source))
										return yield* Effect.fail(
											new Error(
												"A newly generated project resource has no body.",
											),
										);
									return {
										uid: identity.resourceUid,
										version: identity.version,
										url: yield* publishResourceFx(source.resource),
									};
								}),
						);
						yield* queryFx(
							client,
							"INSERT INTO serakki_projects (project_id, state, descriptor) VALUES ($1, $2, $3)",
							[
								JSON.stringify(project.projectId),
								JSON.stringify(
									serializePostgresProjectStateFn({
										project,
										notes: [],
										locations,
									}),
								),
								JSON.stringify(readProjectDescriptorFn(project)),
							],
						);
						yield* writePostgresProjectResourceUrlsFx({
							client,
							projectId: project.projectId,
							locations,
						});
						return project;
					}),
				),
			deleteProjectFx: (projectId) =>
				transactionFx("delete-project", (client) =>
					Effect.try(() => IdSchema.parse(projectId)).pipe(
						Effect.flatMap((id) =>
							queryFx(client, "DELETE FROM serakki_projects WHERE project_id = $1", [
								JSON.stringify(id),
							]),
						),
						Effect.asVoid,
					),
				),
			listProjectsFx: Effect.tryPromise(async () => {
				const rows = await pool.query<{
					project_id: string;
					descriptor: string;
				}>("SELECT project_id, descriptor FROM serakki_projects");
				const candidates = rows.rows.map((row) => {
					const project = ProjectDescriptorSchema.parse(JSON.parse(row.descriptor));
					if (JSON.stringify(project.projectId) !== row.project_id)
						throw new Error(
							"Project descriptor identity differs from its database key.",
						);
					return {
						type: "valid" as const,
						ownership: "managed" as const,
						project,
					};
				});
				return candidates.sort(
					(left, right) =>
						right.project.updatedAtMs - left.project.updatedAtMs ||
						left.project.projectId.localeCompare(right.project.projectId),
				);
			}).pipe(Effect.mapError((cause) => readFailureFn("list-projects", cause))),

			readProjectFx: (projectId) =>
				readStateFx(pool, projectId).pipe(
					Effect.map((state) => state?.project ?? null),
					Effect.mapError((cause) => readFailureFn("read-project", cause)),
				),
			refreshProjectFx: (projectId) =>
				repository.readProjectFx(projectId).pipe(
					Effect.flatMap((project) =>
						project === null
							? Effect.fail(
									new ProjectRepositoryError({
										operation: "refresh-project",
										message: `Editor project ${projectId} does not exist.`,
									}),
								)
							: Effect.succeed(project),
					),
				),
			listNotesFx: (projectId) =>
				readStateFx(pool, projectId).pipe(
					Effect.flatMap((state) =>
						state === null
							? Effect.fail(new Error(`Editor project ${projectId} does not exist.`))
							: Effect.succeed(state.notes),
					),
					Effect.mapError((cause) => readFailureFn("list-notes", cause)),
				),
			upsertItemFx: (props) =>
				mutateFx("upsert-item", props.projectId, (scratch) => scratch.upsertItemFx(props)),
			deleteItemFx: (props) =>
				mutateFx("delete-item", props.projectId, (scratch) => scratch.deleteItemFx(props)),
			replaceConfigFx: (props) =>
				mutateFx("replace-config", props.projectId, (scratch) =>
					scratch.replaceConfigFx(props),
				),
			saveResourceMetadataFx: (props) =>
				mutateFx("save-resource-metadata", props.projectId, (scratch) =>
					scratch.saveResourceMetadataFx(props),
				),
			replaceResourceFx: (props) =>
				mutateFx("replace-resource", props.projectId, (scratch) =>
					scratch.replaceResourceFx(props),
				),
			deleteResourceFx: (props) =>
				mutateFx("delete-resource", props.projectId, (scratch) =>
					scratch.deleteResourceFx(props),
				),
			createNoteFx: (props) =>
				mutateFx("create-note", props.projectId, (scratch) => scratch.createNoteFx(props)),
			updateNoteFx: (props) =>
				mutateFx("update-note", props.projectId, (scratch) => scratch.updateNoteFx(props)),
			deleteNoteFx: (props) =>
				mutateFx("delete-note", props.projectId, (scratch) => scratch.deleteNoteFx(props)),
			readResourceLocationFx: ({ projectId, resourceUid, version }) =>
				Effect.gen(function* () {
					yield* Effect.try(() => {
						IdSchema.parse(projectId);
						IdSchema.parse(resourceUid);
						z.string().min(1).parse(version);
					});
					const result = yield* queryFx<{
						url: string;
					}>(
						pool,
						"SELECT url FROM serakki_project_resource_urls WHERE project_id = $1 AND resource_uid = $2 AND version = $3",
						[
							JSON.stringify(projectId),
							JSON.stringify(resourceUid),
							JSON.stringify(version),
						],
					);
					const row = result.rows[0];
					return row === undefined
						? null
						: yield* Effect.try(() => z.string().min(1).parse(JSON.parse(row.url)));
				}).pipe(Effect.mapError((cause) => readFailureFn("read-project", cause))),
		};
		return repository;
	},
);
