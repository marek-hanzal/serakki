import type { PostgresProjectResourceLocationSchema } from "~/project-authoring/schema/PostgresProjectResourceLocationSchema";
import { withPostgresProjectTransactionFx } from "~/project-authoring/fx/withPostgresProjectTransactionFx";
import { seedPostgresProjectFx } from "~/project-authoring/fx/seedPostgresProjectFx";
import { writePostgresProjectResourceUrlsFx } from "~/project-authoring/fx/writePostgresProjectResourceUrlsFx";
import { PostgresProjectStateSchema } from "~/project-authoring/schema/PostgresProjectStateSchema";
import { serializePostgresProjectStateFn } from "~/project-authoring/fn/serializePostgresProjectStateFn";
import { readProjectDescriptorFn } from "~/project-authoring/fn/readProjectDescriptorFn";
import { ProjectDescriptorSchema } from "~/project-authoring/schema/ProjectDescriptorSchema";
import { Effect } from "effect";
import type { Kysely, Transaction } from "kysely";
import type { Database } from "~/database/type/Database";
import { z } from "zod";
import { createMemoryProjectRepositoryFx } from "~/project-authoring/fx/createMemoryProjectRepositoryFx";
import {
	ProjectRepositoryError,
	type ProjectRepositoryOperation,
} from "~/project-authoring/error/ProjectRepositoryError";
import type { ProjectRepositoryService } from "~/project-authoring/service/ProjectRepository";
import type { OwnedEditorProjectRepository } from "~/project-authoring/service/EditorProjectServiceOwnership";
import { IdSchema } from "~/game-value/schema/IdSchema";
import type { ResourceSchema } from "~/game-config-resource/schema/ResourceSchema";

export namespace createPostgresProjectRepositoryFx {
	export interface Props {
		readonly database: Kysely<Database>;
		readonly publishResourceFx: (
			resource: ResourceSchema.Type,
		) => Effect.Effect<string, unknown>;
	}
	export interface Repository
		extends ProjectRepositoryService,
			Pick<OwnedEditorProjectRepository, "refreshProjectFx"> {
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
	function* ({ database, publishResourceFx }: createPostgresProjectRepositoryFx.Props) {
		const transactionFx = <A>(
			operation: ProjectRepositoryOperation,
			runFx: (transaction: Transaction<Database>) => Effect.Effect<A, unknown>,
		) =>
			withPostgresProjectTransactionFx({
				database,
				operation,
				runFx,
			});

		const parseStateFx = (value: unknown) =>
			Effect.try(() => {
				if (typeof value !== "string")
					throw new Error("Stored project state must be JSON text.");
				return PostgresProjectStateSchema.parse(JSON.parse(value));
			});
		const readStateFx = (connection: Kysely<Database>, projectId: string, lock = false) =>
			Effect.gen(function* () {
				yield* Effect.try(() => IdSchema.parse(projectId));
				const row = yield* Effect.tryPromise(() => {
					const query = connection
						.selectFrom("project")
						.select("state")
						.where("id", "=", JSON.stringify(projectId));
					return (lock ? query.forUpdate() : query).executeTakeFirst();
				});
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
			transaction: Transaction<Database>,
			previousId: string,
			state: PostgresProjectStateSchema.Type,
			previousLocations: readonly PostgresProjectResourceLocationSchema.Type[],
		) =>
			Effect.gen(function* () {
				yield* Effect.tryPromise(() =>
					transaction
						.updateTable("project")
						.set({
							id: JSON.stringify(state.project.projectId),
							state: JSON.stringify(serializePostgresProjectStateFn(state)),
							descriptor: JSON.stringify(readProjectDescriptorFn(state.project)),
						})
						.where("id", "=", JSON.stringify(previousId))
						.execute(),
				);
				yield* writePostgresProjectResourceUrlsFx({
					transaction,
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
			transactionFx(operation, (transaction) =>
				Effect.gen(function* () {
					const state = yield* readStateFx(transaction, projectId, true);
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
						transaction,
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
				transactionFx("create-project", (transaction) =>
					seedPostgresProjectFx(transaction, seed),
				),
			createProjectFx: (props) =>
				transactionFx("create-project", (transaction) =>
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
						yield* Effect.tryPromise(() =>
							transaction
								.insertInto("project")
								.values({
									id: JSON.stringify(project.projectId),
									state: JSON.stringify(
										serializePostgresProjectStateFn({
											project,
											notes: [],
											locations,
										}),
									),
									descriptor: JSON.stringify(readProjectDescriptorFn(project)),
								})
								.execute(),
						);
						yield* writePostgresProjectResourceUrlsFx({
							transaction,
							projectId: project.projectId,
							locations,
						});
						return project;
					}),
				),
			deleteProjectFx: (projectId) =>
				transactionFx("delete-project", (transaction) =>
					Effect.try(() => IdSchema.parse(projectId)).pipe(
						Effect.flatMap((id) =>
							Effect.tryPromise(() =>
								transaction
									.deleteFrom("project")
									.where("id", "=", JSON.stringify(id))
									.execute(),
							),
						),
						Effect.asVoid,
					),
				),
			listProjectsFx: Effect.tryPromise(async () => {
				const rows = await database
					.selectFrom("project")
					.select([
						"id",
						"descriptor",
					])
					.execute();
				const candidates = rows.map((row) => {
					const project = ProjectDescriptorSchema.parse(JSON.parse(row.descriptor));
					if (JSON.stringify(project.projectId) !== row.id)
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
				readStateFx(database, projectId).pipe(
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
				readStateFx(database, projectId).pipe(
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
					const row = yield* Effect.tryPromise(() =>
						database
							.selectFrom("project_resource")
							.select("url")
							.where("projectId", "=", JSON.stringify(projectId))
							.where("resourceId", "=", JSON.stringify(resourceUid))
							.where("version", "=", JSON.stringify(version))
							.executeTakeFirst(),
					);
					return row === undefined
						? null
						: yield* Effect.try(() => z.string().min(1).parse(JSON.parse(row.url)));
				}).pipe(Effect.mapError((cause) => readFailureFn("read-project", cause))),
		};
		return repository;
	},
);
