import { Effect, Random, Semaphore } from "effect";
import { SerakkiAppVersion } from "~shared/SerakkiAppMetadata";
import { serializeGameConfigFn } from "~/game-config/fn/serializeGameConfigFn";
import { GameProjectJsonSchema } from "~/game-config-source/schema/GameProjectJsonSchema";
import { GameFileSchema } from "~/game-config-source/schema/GameFileSchema";
import { GameProjectManifestSchema } from "~/game-config-source/schema/GameProjectManifestSchema";
import { admitSerakkiVersionFx } from "~/application-version/fx/admitSerakkiVersionFx";
import { parseNoteFileFx } from "~/project-note/fx/parseNoteFileFx";
import {
	GameProjectGameSchemaReference,
	GameProjectItemSchemaReference,
} from "~/game-config-source/constant/GameProjectReference";
import { encodeGameProjectFileStemFn } from "~/game-config-source/fn/encodeGameProjectFileStemFn";
import { readResourceContentTypeFn } from "~/game-config-resource/fn/readResourceContentTypeFn";
import type { RemoteFileSystem } from "~/remote-filesystem/service/RemoteFileSystem";
import type { MemoryProjectResource } from "~/project-resource/type/MemoryProjectResource";
import type {
	ProjectPayloadSchema,
	ProjectCommitPayloadSchema,
} from "~/project-authoring/schema/ProjectPayloadSchema";
import type { NoteSchema } from "~/project-note/schema/NoteSchema";
import type { ProjectRepositoryService } from "~/project-authoring/service/ProjectRepository";
import { ProjectWriteAdmission } from "~/project-authoring/service/ProjectWriteAdmission";
import {
	ProjectRepositoryError,
	type ProjectRepositoryOperation,
} from "~/project-authoring/error/ProjectRepositoryError";
import { createMemoryProjectRepositoryFx } from "~/project-authoring/fx/createMemoryProjectRepositoryFx";
import { readRemoteProjectFx } from "~/project-authoring/fx/readRemoteProjectFx";
import { readProjectDescriptorFn } from "~/project-authoring/fn/readProjectDescriptorFn";
import { readPortableProjectFileCollisionFn } from "~/project-authoring/fn/readPortableProjectFileCollisionFn";

export namespace createRemoteProjectRepositoryFx {
	export interface Repository extends ProjectRepositoryService {
		readonly refreshProjectFx: (
			projectId: string,
		) => Effect.Effect<ProjectPayloadSchema.Type, ProjectRepositoryError>;
		readonly readResourcesFn: () => readonly MemoryProjectResource[];
	}
}

const encodeJsonFn = (value: unknown) =>
	new TextEncoder().encode(`${JSON.stringify(value, undefined, "\t")}\n`);
const failureFn = (operation: ProjectRepositoryOperation, cause: unknown) =>
	cause instanceof ProjectRepositoryError
		? cause
		: new ProjectRepositoryError({
				operation,
				message: `Remote project operation failed: ${operation}.`,
				cause,
			});
const projectResultFn = (_result: unknown, project: ProjectPayloadSchema.Type) => project;
const commitResultFn = (
	result: ProjectCommitPayloadSchema.Type,
	project: ProjectPayloadSchema.Type,
) => ({
	...project,
	previousRevision: result.previousRevision,
});

/** Creates the same portable files as desktop; unchanged media remain unopened. */
const prepareFilesFx = Effect.fn("prepareRemoteProjectFilesFx")(function* (
	root: string,
	project: ProjectPayloadSchema.Type,
	notes: readonly NoteSchema.Type[],
	sources: readonly MemoryProjectResource[],
) {
	const { items, $schema: _schema, ...game } = serializeGameConfigFn(project.config);
	const targets = [
		`${root}schema.json`,
		`${root}game.json`,
		`${root}project.json`,
		...Object.keys(items).map((uid) => `${root}items/${encodeGameProjectFileStemFn(uid)}.json`),
		...notes.map(({ noteId }) => `${root}notes/${encodeGameProjectFileStemFn(noteId)}.json`),
	];
	for (const resource of project.resources) {
		if (resource.uid === "." || resource.uid === ".." || /[/\\\0]/.test(resource.uid))
			return yield* Effect.fail(
				new Error(
					`Resource ${JSON.stringify(resource.uid)} cannot be represented by a source filename.`,
				),
			);
		const extension =
			resource.type === "artwork" || resource.type === "image" ? ".avif" : ".ogg";
		targets.push(
			`${root}${resource.type}/${resource.uid}.json`,
			`${root}${resource.type}/${resource.uid}${extension}`,
		);
	}
	// Include lazy existing bodies and admit identities before a Map can collapse exact targets.
	const collision = readPortableProjectFileCollisionFn(targets);
	if (collision !== undefined)
		return yield* Effect.fail(
			new Error(
				`Editor files ${JSON.stringify(collision.previous)} and ${JSON.stringify(collision.target)} collide on this filesystem.`,
			),
		);
	const files = new Map<string, Uint8Array>();
	files.set(`${root}schema.json`, encodeJsonFn(GameProjectJsonSchema));
	files.set(
		`${root}game.json`,
		encodeJsonFn({
			$schema: GameProjectGameSchemaReference,
			version: project.version,
			...game,
		}),
	);
	for (const [uid, item] of Object.entries(items))
		files.set(
			`${root}items/${encodeGameProjectFileStemFn(uid)}.json`,
			encodeJsonFn({
				$schema: GameProjectItemSchemaReference,
				item,
			}),
		);
	for (const resource of project.resources) {
		files.set(
			`${root}${resource.type}/${resource.uid}.json`,
			encodeJsonFn({
				title: resource.title,
			}),
		);
	}
	for (const { source } of sources) {
		if (!("resource" in source)) continue;
		const resource = source.resource;
		const extension =
			resource.type === "artwork" || resource.type === "image" ? ".avif" : ".ogg";
		files.set(`${root}${resource.type}/${resource.uid}${extension}`, resource.bytes);
	}
	for (const { noteId, projectId: _projectId, ...body } of notes)
		files.set(`${root}notes/${encodeGameProjectFileStemFn(noteId)}.json`, encodeJsonFn(body));
	files.set(
		`${root}project.json`,
		encodeJsonFn({
			serakki: SerakkiAppVersion,
			revision: project.revision,
		}),
	);
	return files;
});

/** Portable S3 files are authoritative. Memory repositories only validate and plan one admitted operation. */
export const createRemoteProjectRepositoryFx = Effect.fn("createRemoteProjectRepositoryFx")(
	function* (fileSystem: RemoteFileSystem) {
		const admission = yield* ProjectWriteAdmission;
		const operations = yield* Semaphore.make(1);
		const admittedSources = new Map<string, readonly MemoryProjectResource[]>();
		const readRootsFx = fileSystem
			.listFx("editor/projects/")
			.pipe(
				Effect.map((entries) =>
					entries
						.filter(({ path }) => /^editor\/projects\/[^/]+\/project\.json$/.test(path))
						.map(({ path }) => path.slice(0, -"project.json".length)),
				),
			);
		const readRootFx = (projectId: string) =>
			Effect.gen(function* () {
				const roots = yield* readRootsFx;
				const games = yield* fileSystem.readFilesFx(
					roots.map((root) => `${root}game.json`),
				);
				const matching: string[] = [];
				for (const root of roots) {
					const bytes = games.get(`${root}game.json`);
					const game = yield* Effect.try(() =>
						bytes == null
							? null
							: GameFileSchema.parse(JSON.parse(new TextDecoder().decode(bytes))),
					).pipe(Effect.catch(() => Effect.succeed(null)));
					if (game?.meta.id === projectId) matching.push(root);
				}
				if (matching.length > 1)
					return yield* Effect.fail(
						new Error(`Project ${projectId} has duplicate source directories.`),
					);
				return matching[0] ?? null;
			});
		const readStateFx = (projectId: string) =>
			Effect.gen(function* () {
				const root = yield* readRootFx(projectId);
				if (root === null) return null;
				const state = yield* readRemoteProjectFx(fileSystem, root);
				admittedSources.set(projectId, state.sources);
				return state;
			});
		const requireStateFx = (projectId: string) =>
			readStateFx(projectId).pipe(
				Effect.flatMap((state) =>
					state === null
						? Effect.fail(new Error(`Project ${projectId} does not exist.`))
						: Effect.succeed(state),
				),
			);
		const persistFx = (
			root: string,
			project: ProjectPayloadSchema.Type,
			notes: readonly NoteSchema.Type[],
			sources: readonly MemoryProjectResource[],
			previous?: readRemoteProjectFx.Project,
		) =>
			Effect.gen(function* () {
				const next = yield* prepareFilesFx(root, project, notes, sources);
				const writes: RemoteFileSystem.FileWrite[] = [];
				for (const [path, bytes] of next) {
					const before = previous?.files.get(path);
					if (
						before !== undefined &&
						before.length === bytes.length &&
						before.every((value, index) => value === bytes[index])
					)
						continue;
					const resource = sources.find(
						({ source }) =>
							"resource" in source &&
							path ===
								`${root}${source.resource.type}/${source.resource.uid}${source.resource.type === "artwork" || source.resource.type === "image" ? ".avif" : ".ogg"}`,
					);
					writes.push({
						path,
						bytes,
						contentType:
							resource !== undefined && "resource" in resource.source
								? readResourceContentTypeFn(resource.source.resource.type)
								: "application/json",
					});
				}
				// Publish the ordinary desktop marker last; this is an ordered file plan, not a snapshot transaction.
				const markerPath = `${root}project.json`;
				const retainedMedia = new Set(
					project.resources.map(
						(resource) =>
							`${root}${resource.type}/${resource.uid}${resource.type === "artwork" || resource.type === "image" ? ".avif" : ".ogg"}`,
					),
				);
				const deletes = [
					...(previous?.files.keys() ?? []),
				].filter((path) => !next.has(path));
				for (const resource of previous?.project.resources ?? []) {
					const path = `${root}${resource.type}/${resource.uid}${resource.type === "artwork" || resource.type === "image" ? ".avif" : ".ogg"}`;
					if (!retainedMedia.has(path)) deletes.push(path);
				}
				const collision = readPortableProjectFileCollisionFn([
					...writes.map(({ path }) => path),
					...deletes,
				]);
				if (collision !== undefined)
					return yield* Effect.fail(
						new Error(
							`Editor file operations for ${JSON.stringify(collision.previous)} and ${JSON.stringify(collision.target)} collide.`,
						),
					);
				yield* fileSystem.writeFilesFx(writes.filter(({ path }) => path !== markerPath));
				yield* fileSystem.removeFilesFx(deletes);
				const marker = writes.find(({ path }) => path === markerPath);
				if (marker !== undefined)
					yield* fileSystem.writeFx(marker.path, marker.bytes, marker.contentType);
				const persisted = yield* readRemoteProjectFx(fileSystem, root);
				if (
					previous !== undefined &&
					previous.project.projectId !== persisted.project.projectId
				)
					admittedSources.delete(previous.project.projectId);
				admittedSources.set(persisted.project.projectId, persisted.sources);
				return {
					...persisted.project,
					createdAtMs: previous?.project.createdAtMs ?? persisted.project.createdAtMs,
				};
			});
		const writeFx = <A>(
			operation: ProjectRepositoryOperation,
			runFx: Effect.Effect<A, unknown>,
		) =>
			admission
				.admitWriteFx(operation, operations.withPermits(1)(Effect.uninterruptible(runFx)))
				.pipe(Effect.mapError((cause) => failureFn(operation, cause)));
		const readMutationFx = (projectId: string) =>
			Effect.gen(function* () {
				const state = yield* requireStateFx(projectId);
				const scratch = yield* createMemoryProjectRepositoryFx({
					projects: [
						state.project,
					],
					notes: state.notes,
					resources: state.sources,
				});
				return {
					state,
					scratch,
				};
			});
		const mutateFx = <A, B>(
			operation: ProjectRepositoryOperation,
			projectId: string,
			runFx: (
				scratch: createMemoryProjectRepositoryFx.Repository,
			) => Effect.Effect<A, unknown>,
			resultFn: (result: A, project: ProjectPayloadSchema.Type) => B,
		) =>
			writeFx(
				operation,
				Effect.gen(function* () {
					const { state, scratch } = yield* readMutationFx(projectId);
					const result = yield* runFx(scratch);
					const candidates = yield* scratch.listProjectsFx;
					const candidate = candidates[0];
					if (candidate?.type !== "valid")
						return yield* Effect.fail(
							new Error("The project operation lost its project."),
						);
					const nextId = candidate.project.projectId;
					if (nextId !== projectId && (yield* readStateFx(nextId)) !== null)
						return yield* Effect.fail(new Error(`Project ${nextId} already exists.`));
					const project = yield* scratch.readProjectFx(nextId);
					if (project === null)
						return yield* Effect.fail(
							new Error("The project operation lost its project."),
						);
					const notes = yield* scratch.listNotesFx(nextId);
					return resultFn(
						result,
						yield* persistFx(
							state.root,
							project,
							notes,
							scratch.readResourcesFn(),
							state,
						),
					);
				}),
			);
		const repository: createRemoteProjectRepositoryFx.Repository = {
			awaitIdleFx: operations.withPermits(1)(Effect.void),
			readResourcesFn: () =>
				[
					...admittedSources.values(),
				].flat(),
			createProjectFx: (props) =>
				writeFx(
					"create-project",
					Effect.gen(function* () {
						const scratch = yield* createMemoryProjectRepositoryFx({
							projects: [],
						});
						const project = yield* scratch.createProjectFx(props);
						if ((yield* readStateFx(project.projectId)) !== null)
							return yield* Effect.fail(
								new Error(`Project ${project.projectId} already exists.`),
							);
						const suffix = Math.abs(yield* Random.nextInt).toString(36);
						const root = `editor/projects/${encodeGameProjectFileStemFn(project.projectId).replaceAll("%2E", ".")}-${suffix}/`;
						if ((yield* fileSystem.listFx(root)).length > 0)
							return yield* Effect.fail(
								new Error("Project directory already exists."),
							);
						return yield* persistFx(root, project, [], scratch.readResourcesFn());
					}),
				),
			deleteProjectFx: (projectId) =>
				writeFx(
					"delete-project",
					Effect.gen(function* () {
						const state = yield* readStateFx(projectId);
						if (state === null) return;
						yield* fileSystem.removeFilesFx(
							(yield* fileSystem.listFx(state.root)).map(({ path }) => path),
						);
						admittedSources.delete(projectId);
					}),
				),
			listProjectsFx: Effect.gen(function* () {
				return yield* Effect.forEach(
					yield* readRootsFx,
					(root) =>
						readRemoteProjectFx(fileSystem, root).pipe(
							Effect.map((state) => {
								const icon = state.sources.find(
									({ identity }) =>
										identity.resourceUid ===
										state.project.config.resources?.icon,
								)?.source;
								return {
									type: "valid" as const,
									ownership: "managed" as const,
									project: readProjectDescriptorFn(state.project),
									iconUrl:
										icon !== undefined && "url" in icon ? icon.url : undefined,
								};
							}),
							Effect.catch((cause) =>
								Effect.succeed({
									type: "invalid" as const,
									root,
									title: root.split("/").at(-2) ?? root,
									validationError:
										cause instanceof Error ? cause.message : String(cause),
								}),
							),
						),
					{
						concurrency: 4,
					},
				);
			}).pipe(Effect.mapError((cause) => failureFn("list-projects", cause))),
			readProjectFx: (projectId) =>
				readStateFx(projectId).pipe(
					Effect.map((state) => state?.project ?? null),
					Effect.mapError((cause) => failureFn("read-project", cause)),
				),
			refreshProjectFx: (projectId) =>
				requireStateFx(projectId).pipe(
					Effect.map((state) => state.project),
					Effect.mapError((cause) => failureFn("refresh-project", cause)),
				),
			listNotesFx: (projectId) =>
				Effect.gen(function* () {
					const root = yield* readRootFx(projectId);
					if (root === null)
						return yield* Effect.fail(
							new Error(`Project ${projectId} does not exist.`),
						);
					const noteRoot = `${root}notes/`;
					const notePaths = (yield* fileSystem.listFx(noteRoot))
						.filter(({ path }) => path.startsWith(noteRoot) && path.endsWith(".json"))
						.map(({ path }) => path);
					// Notes still admit the live project writer, without loading or compiling unrelated source.
					const files = yield* fileSystem.readFilesFx([
						`${root}project.json`,
						...notePaths,
					]);
					const readSourceFx = (path: string) =>
						Effect.try(() => {
							const bytes = files.get(path);
							if (bytes == null) throw new Error(`Project file ${path} is missing.`);
							return new TextDecoder().decode(bytes);
						});
					const marker = yield* readSourceFx(`${root}project.json`).pipe(
						Effect.flatMap((source) =>
							Effect.try(() => GameProjectManifestSchema.parse(JSON.parse(source))),
						),
					);
					yield* admitSerakkiVersionFx("Editor project", marker.serakki);
					const notes = yield* Effect.forEach(
						notePaths,
						(path) =>
							readSourceFx(path).pipe(
								Effect.flatMap((source) =>
									Effect.try((): unknown => JSON.parse(source)),
								),
								Effect.flatMap((value) =>
									parseNoteFileFx({
										projectId,
										file: path,
										stem: path.slice(noteRoot.length, -".json".length),
										value,
									}),
								),
							),
						{
							concurrency: 8,
						},
					);
					return notes.sort(
						(left, right) =>
							right.updatedAtMs - left.updatedAtMs ||
							left.noteId.localeCompare(right.noteId),
					);
				}).pipe(Effect.mapError((cause) => failureFn("list-notes", cause))),
			upsertItemFx: (props) =>
				writeFx(
					"upsert-item",
					Effect.gen(function* () {
						const { state, scratch } = yield* readMutationFx(props.projectId);
						const commit = yield* scratch.upsertItemFx(props);
						// Keep full portable-target validation, but an upsert owns only its Item and marker.
						const files = yield* prepareFilesFx(
							state.root,
							{
								...state.project,
								...commit,
							},
							state.notes,
							state.sources,
						);
						const writes = yield* Effect.try(() =>
							[
								`${state.root}items/${encodeGameProjectFileStemFn(props.item.uid)}.json`,
								`${state.root}project.json`,
							].map((path) => {
								const bytes = files.get(path);
								if (bytes === undefined)
									throw new Error(`Missing prepared project file ${path}.`);
								return {
									path,
									bytes,
								};
							}),
						);
						// Confirm the Item PUT before publishing its revision; neither ACK needs a readback.
						for (const { path, bytes } of writes) {
							const before = state.files.get(path);
							if (
								before !== undefined &&
								before.length === bytes.length &&
								before.every((value, index) => value === bytes[index])
							)
								continue;
							yield* fileSystem.writeFx(path, bytes, "application/json");
						}
						return commit;
					}),
				),
			deleteItemFx: (props) =>
				mutateFx(
					"delete-item",
					props.projectId,
					(scratch) => scratch.deleteItemFx(props),
					commitResultFn,
				),
			replaceConfigFx: (props) =>
				mutateFx(
					"replace-config",
					props.projectId,
					(scratch) => scratch.replaceConfigFx(props),
					commitResultFn,
				),
			saveResourceMetadataFx: (props) =>
				mutateFx(
					"save-resource-metadata",
					props.projectId,
					(scratch) => scratch.saveResourceMetadataFx(props),
					projectResultFn,
				),
			replaceResourceFx: (props) =>
				mutateFx(
					"replace-resource",
					props.projectId,
					(scratch) => scratch.replaceResourceFx(props),
					projectResultFn,
				),
			deleteResourceFx: (props) =>
				mutateFx(
					"delete-resource",
					props.projectId,
					(scratch) => scratch.deleteResourceFx(props),
					projectResultFn,
				),
			createNoteFx: (props) =>
				mutateFx(
					"create-note",
					props.projectId,
					(scratch) => scratch.createNoteFx(props),
					(note) => note,
				),
			updateNoteFx: (props) =>
				mutateFx(
					"update-note",
					props.projectId,
					(scratch) => scratch.updateNoteFx(props),
					(note) => note,
				),
			deleteNoteFx: (props) =>
				mutateFx(
					"delete-note",
					props.projectId,
					(scratch) => scratch.deleteNoteFx(props),
					() => undefined,
				),
		};
		return repository;
	},
);
