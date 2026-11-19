import { Cause, Context, Effect, Exit, FileSystem, Path, Semaphore } from "effect";
import { match, P } from "ts-pattern";

import { createFilesystemWriteFx } from "~/filesystem-write/fx/createFilesystemWriteFx";
import { createMemoryProjectRepositoryFx } from "~studio/project-authoring/fx/createMemoryProjectRepositoryFx";
import { createProjectAutosaveFx } from "~studio/project-authoring/fx/createProjectAutosaveFx";
import { cloneProjectFn } from "~studio/project-authoring/fn/cloneProjectFn";
import { ProjectRepositoryError } from "~studio/project-authoring/error/ProjectRepositoryError";
import type { ProjectPayloadSchema } from "~studio/project-authoring/schema/ProjectPayloadSchema";
import type { OwnedStudioProjectRepository } from "~studio/project-authoring/type/OwnedStudioProjectRepository";
import type { LoadedProjectState } from "~studio/project-authoring/type/LoadedProjectState";
import type { ProjectState } from "~studio/project-authoring/type/ProjectState";
import { createProjectCatalogFx } from "~studio/project-authoring/fx/createProjectCatalogFx";
import { createBuildOperationsFx } from "~studio/project-authoring/fx/createBuildOperationsFx";
import { createCommitOperationsFx } from "~studio/project-authoring/fx/createCommitOperationsFx";
import { createLifecycleOperationsFx } from "~studio/project-authoring/fx/createLifecycleOperationsFx";
import { persistFilesystemProjectSnapshotFx } from "~studio/project-authoring/fx/persistFilesystemProjectSnapshotFx";
import { prepareProjectMaterialsFx } from "~studio/project-authoring/fx/prepareProjectMaterialsFx";
import { RuntimeIdentityFx } from "~/runtime-identity/context/RuntimeIdentityFx";
import { withNodeImageProcessingFx } from "~studio/image-processing/fx/withNodeImageProcessingFx";
import { EngineImage } from "~/engine-worker/service/EngineImage";

const HeldProjectPublication = Context.Reference<
	| {
			readonly owner: symbol;
			readonly fiberId: number;
	  }
	| undefined
>("Serakki/ProjectPublication/Held", {
	defaultValue: () => undefined,
});

export namespace createFilesystemStudioProjectRepositoryFx {
	export interface Props {
		readonly catalogPath: string;
		readonly projectsRoot: string;
	}
}

/** One shared memory repository, with only native catalog/media/build/persistence at its edge. */
export const createFilesystemStudioProjectRepositoryFx = Effect.fn(
	"createFilesystemStudioProjectRepositoryFx",
)(function* ({ catalogPath, projectsRoot }: createFilesystemStudioProjectRepositoryFx.Props) {
	const fileSystem = yield* FileSystem.FileSystem;
	const path = yield* Path.Path;
	const image = yield* EngineImage;
	const operations = yield* Semaphore.make(1);
	const filesystemWrite = yield* createFilesystemWriteFx();
	const states = new Map<string, ProjectState>();
	const publicationTokens = new WeakMap<
		ProjectPayloadSchema.Type,
		{
			readonly configToken: symbol;
			readonly authoringToken: string;
			readonly notes: createMemoryProjectRepositoryFx.Snapshot["notes"];
		}
	>();
	const nextIdentityFx = yield* RuntimeIdentityFx;
	const publicationPrefix = yield* nextIdentityFx;
	let publicationSequence = 0;
	const readPublicationTokensFx = ({
		project,
		notes,
	}: createMemoryProjectRepositoryFx.Snapshot) =>
		Effect.sync(() => {
			const previous = publicationTokens.get(project);
			if (previous?.notes === notes) return previous;
			const authoringToken = `${publicationPrefix}:${++publicationSequence}`;
			const tokens = {
				// Graph and SQL read configuration; Note edits preserve their existing pins.
				configToken: previous?.configToken ?? Symbol(),
				authoringToken,
				notes,
			};
			publicationTokens.set(project, tokens);
			return tokens;
		});
	const permitOwner = Symbol();
	const withPublicationPermitFx = <Value, Failure, Requirements>(
		effect: Effect.Effect<Value, Failure, Requirements>,
	) =>
		Effect.gen(function* () {
			const held = yield* HeldProjectPublication;
			const fiberId = yield* Effect.fiberId;
			// A publication write calls the existing repository methods in the same fiber.
			return yield* held?.owner === permitOwner && held.fiberId === fiberId
				? effect
				: operations.withPermits(1)(
						effect.pipe(
							Effect.provideService(HeldProjectPublication, {
								owner: permitOwner,
								fiberId,
							}),
						),
					);
		});
	const removeStagingFx = (stagingRoot: string) =>
		fileSystem
			.remove(stagingRoot, {
				force: true,
				recursive: true,
			})
			.pipe(
				// Retirement has no recoverable error channel; preserve the complete cleanup Cause as fatal evidence.
				Effect.catchCause(Effect.die),
			);
	// Failed construction retires both acquired owners; success hands them to repository.closeFx.
	return yield* Effect.acquireUseRelease(
		fileSystem.makeTempDirectory(),
		(stagingRoot) =>
			Effect.acquireUseRelease(
				createProjectAutosaveFx({
					persistFx: (snapshot, previousProjectId) =>
						Effect.gen(function* () {
							const state =
								states.get(snapshot.project.projectId) ??
								states.get(previousProjectId);
							if (state === undefined)
								return yield* Effect.fail(
									new Error(
										`Studio project ${snapshot.project.projectId} has no filesystem target.`,
									),
								);
							// An admitted external source must return before autosave can create lock parents or acknowledge bytes.
							if (state.catalog.ownership === "external")
								yield* fileSystem.access(state.paths.projectFile);
							yield* persistFilesystemProjectSnapshotFx({
								snapshot,
								state,
								filesystemWrite,
							}).pipe(
								Effect.provideService(FileSystem.FileSystem, fileSystem),
								Effect.provideService(Path.Path, path),
								Effect.provideService(EngineImage, image),
							);
						}),
				}),
				(autosave) =>
					Effect.gen(function* () {
						const core = yield* createMemoryProjectRepositoryFx({
							projects: [],
							onChangeFx: autosave.enqueueFx,
							prepareMaterialsFx: (props, isPublishedFn) =>
								withNodeImageProcessingFx(
									Effect.gen(function* () {
										const prepared = yield* prepareProjectMaterialsFx(props);
										const sources = new Map(prepared.sources);
										// Native delivery must serve the accepted bytes before asynchronous autosave reaches the project tree.
										for (const resource of prepared.resources) {
											const source = sources.get(resource.uid);
											if (resource.type !== "material") continue;
											const generated = match(source)
												.with(
													{
														source: P.select({
															resource: P._,
														}),
													},
													(inner) => inner,
												)
												.otherwise(() => undefined);
											if (generated === undefined) continue;
											const directory = yield* Effect.acquireRelease(
												fileSystem.makeTempDirectory({
													directory: stagingRoot,
												}),
												(directory) =>
													isPublishedFn()
														? Effect.void
														: removeStagingFx(directory),
											);
											const target = path.join(
												directory,
												String(resource.uid),
											);
											yield* fileSystem
												.writeFile(target, generated.resource.bytes)
												.pipe(Effect.uninterruptible);
											sources.set(resource.uid, {
												source: {
													path: target,
												},
											});
										}
										return {
											...prepared,
											sources,
										};
									}).pipe(
										Effect.provideService(FileSystem.FileSystem, fileSystem),
									),
								),
						});
						const readStateFx = (projectId: string) =>
							Effect.gen(function* () {
								const state = states.get(projectId);
								const snapshot = yield* core.readSnapshotFx(projectId);
								if (state === undefined || snapshot === null)
									return yield* Effect.fail(
										new ProjectRepositoryError({
											operation: "read-project",
											message: `Studio project ${projectId} does not exist.`,
										}),
									);
								return {
									...state,
									...snapshot,
								} satisfies LoadedProjectState;
							});
						const catalog = yield* createProjectCatalogFx({
							catalogPath,
							projectsRoot,
						});
						const projects = yield* createLifecycleOperationsFx({
							catalog,
							filesystemWrite,
							operations,
							projectsRoot,
							states,
							core,
							autosave,
							readPublicationTokensFx,
							readStateFx,
						});
						const commits = yield* createCommitOperationsFx({
							withPermitFx: withPublicationPermitFx,
							readStateFx,
							core,
							stagingRoot,
						});
						const builds = yield* createBuildOperationsFx({
							filesystemWrite,
							operations,
							readStateFx,
							core,
							autosave,
						});
						const repository: OwnedStudioProjectRepository = {
							...core,
							...projects,
							...commits,
							...builds,
							awaitIdleFx: operations.withPermits(1)(
								core.awaitIdleFx.pipe(Effect.andThen(autosave.awaitIdleFx)),
							),
							awaitProjectIdleFx: (projectId) =>
								operations.withPermits(1)(
									core.awaitIdleFx.pipe(
										Effect.andThen(autosave.awaitProjectIdleFx(projectId)),
									),
								),
							readPersistenceStatusFx: autosave.readStatusFx,
							readProjectFx: (projectId) =>
								withPublicationPermitFx(core.readProjectFx(projectId)),
							listNotesFx: (projectId) =>
								withPublicationPermitFx(core.listNotesFx(projectId)),
							upsertItemFx: (props) =>
								withPublicationPermitFx(core.upsertItemFx(props)),
							deleteItemFx: (props) =>
								withPublicationPermitFx(core.deleteItemFx(props)),
							saveResourceMetadataFx: (props) =>
								withPublicationPermitFx(core.saveResourceMetadataFx(props)),
							deleteResourcesFx: (props) =>
								withPublicationPermitFx(core.deleteResourcesFx(props)),
							deleteResourceFx: (props) =>
								withPublicationPermitFx(core.deleteResourceFx(props)),
							createNoteFx: (props) =>
								withPublicationPermitFx(core.createNoteFx(props)),
							updateNoteFx: (props) =>
								withPublicationPermitFx(core.updateNoteFx(props)),
							deleteNoteFx: (props) =>
								withPublicationPermitFx(core.deleteNoteFx(props)),
							replaceConfigFx: (props) =>
								withPublicationPermitFx(
									Effect.gen(function* () {
										if (props.config.meta.id !== props.projectId)
											yield* autosave.awaitProjectIdleFx(props.projectId);
										const state = states.get(props.projectId);
										const commit = yield* core.replaceConfigFx(props);
										if (
											commit.projectId !== props.projectId &&
											state !== undefined
										) {
											states.delete(props.projectId);
											states.set(commit.projectId, state);
										}
										return commit;
									}),
								),
							readProjectSnapshotFx: (projectId, knownToken, includeNotes) =>
								withPublicationPermitFx(
									Effect.gen(function* () {
										const snapshot = yield* core.readSnapshotFx(projectId);
										const state = states.get(projectId);
										if (snapshot === null || state === undefined) return null;
										const { configToken: token, authoringToken } =
											yield* readPublicationTokensFx(snapshot);
										return !includeNotes && token === knownToken
											? {
													status: "unchanged" as const,
													token,
												}
											: {
													status: "changed" as const,
													token,
													project: cloneProjectFn(snapshot.project),
													authoringToken,
													...(includeNotes
														? {
																notes: structuredClone(
																	snapshot.notes,
																),
															}
														: {}),
													root: state.paths.root,
												};
									}),
								),
							writeProjectSnapshotFx: ({ token, readProjectIdFn, writeFx }) =>
								withPublicationPermitFx(
									Effect.gen(function* () {
										const projectId = readProjectIdFn();
										const snapshot =
											projectId === undefined
												? null
												: yield* core.readSnapshotFx(projectId);
										if (
											projectId === undefined ||
											snapshot === null ||
											token !==
												(yield* readPublicationTokensFx(snapshot))
													.authoringToken ||
											readProjectIdFn() !== projectId
										)
											return yield* Effect.fail(
												new ProjectRepositoryError({
													operation: "replace-config",
													reason: "snapshot-conflict",
													message:
														"The open project no longer matches this token. Repeat the read and prepare the write from its current value.",
												}),
											);
										const value = yield* writeFx(
											cloneProjectFn(snapshot.project),
										);
										// Read the accepted publication before another writer can take the permit.
										const committed = yield* core.readSnapshotFx(projectId);
										if (committed === null)
											return yield* Effect.die(
												"The accepted MCP write lost its project.",
											);
										return {
											value,
											token: (yield* readPublicationTokensFx(committed))
												.authoringToken,
										};
									}),
								),
							readResourceLocationFx: ({ projectId, resourceUid, body }) =>
								operations.withPermits(1)(
									// biome-ignore lint/complexity/noExcessiveCognitiveComplexity: Resolve the exact snapshot version, source and staged root under the same repository permit so autosave cannot retire the selected file between reads.
									Effect.gen(function* () {
										const snapshot = yield* core.readSnapshotFx(projectId);
										const state = states.get(projectId);
										const resource = snapshot?.project.resources.find(
											({ uid }) => uid === resourceUid,
										);
										if (
											snapshot === null ||
											state === undefined ||
											resource === undefined
										)
											return null;
										const metadata = body === "pack" ? resource.pack : resource;
										if (metadata === undefined) return null;
										const source = snapshot.sources.find(
											({ identity }) =>
												identity.resourceUid === resourceUid &&
												identity.version === resource.version,
										);
										let packType: "artwork" | "image" | undefined;
										if (body === "pack") {
											const type = resource.type;
											if (type !== "artwork" && type !== "image") return null;
											packType = type;
										}
										const admitted =
											body === "pack" ? source?.pack : source?.source;
										const target = yield* match(admitted)
											.with(
												{
													path: P.select(),
												},
												(filePath) => Effect.succeed(filePath),
											)
											.otherwise(() =>
												packType === undefined
													? state.paths.resourceFileFx(resource)
													: state.paths.resourcePackFileFx({
															uid: resource.uid,
															type: packType,
														}),
											);
										const stagingRelative = path.relative(stagingRoot, target);
										const staged =
											stagingRelative !== "" &&
											stagingRelative !== ".." &&
											!stagingRelative.startsWith(`..${path.sep}`) &&
											!path.isAbsolute(stagingRelative);
										return {
											root: staged ? stagingRoot : state.paths.root,
											path: target,
											type: resource.type,
											version: metadata.version,
											fileVersion: staged ? undefined : metadata.version,
										};
									}).pipe(
										Effect.mapError((cause) =>
											cause instanceof ProjectRepositoryError
												? cause
												: new ProjectRepositoryError({
														operation: "read-project",
														message:
															"Studio resource location could not be resolved.",
														cause,
													}),
										),
									),
								),
							closeFx: operations.withPermits(1)(
								// Accepted retirement drains autosave before removing its staged sources, even after cancellation.
								autosave.closeFx.pipe(
									Effect.ensuring(removeStagingFx(stagingRoot)),
									Effect.uninterruptible,
								),
							),
						};
						return repository;
					}),
				(autosave, exit) => (Exit.isFailure(exit) ? autosave.closeFx : Effect.void),
			),
		(stagingRoot, exit) => (Exit.isFailure(exit) ? removeStagingFx(stagingRoot) : Effect.void),
	).pipe(
		// Native startup may recover one typed failure; a cleanup sibling must survive that recovery.
		Effect.catchCause((cause) =>
			cause.reasons.length > 1 && Cause.hasFails(cause)
				? Effect.die(cause)
				: Effect.failCause(cause),
		),
	);
});
