import { Effect, FileSystem, Path, type Semaphore } from "effect";
import { ChildProcessSpawner } from "effect/process/ChildProcessSpawner";
import { match } from "ts-pattern";

import type { createMemoryProjectRepositoryFx } from "~/project-authoring/fx/createMemoryProjectRepositoryFx";
import { ProjectRepositoryError } from "~/project-authoring/error/ProjectRepositoryError";
import type { OwnedEditorProjectRepository } from "~/project-authoring/service/EditorProjectServiceOwnership";
import type { ProjectResourceSchema } from "~/project-authoring/schema/ProjectResourceSchema";
import {
	ProjectResourceReplacementSchema,
	ProjectResourceFileReplacementSchema,
} from "~/project-authoring/schema/ProjectResourceReplacementSchema";
import { optimizeOggOpusResourceFileFx } from "~/game-config-resource/fx/optimizeOggOpusResourceFileFx";
import { prepareVisualResourceFileFx } from "~/game-config-resource/fx/prepareVisualResourceFileFx";
import { validateOggOpusFileFx } from "~/game-config-resource/fx/validateOggOpusFileFx";
import type { LoadedProjectState } from "../ProjectState";

type Operations = Pick<
	OwnedEditorProjectRepository,
	"upsertResourceFilesFx" | "optimizeResourcesFx" | "replaceResourceFx"
>;

export namespace createCommitOperationsFx {
	export interface Props {
		readonly operations: Semaphore.Semaphore;
		readonly readStateFx: (
			projectId: string,
		) => Effect.Effect<LoadedProjectState, ProjectRepositoryError>;
		readonly core: createMemoryProjectRepositoryFx.Repository;
		readonly stagingRoot: string;
	}
}

/** Native media preparation only. Shared memory operations own validation, revisions and publication. */
export const createCommitOperationsFx = Effect.fn("createCommitOperationsFx")(function* ({
	operations,
	readStateFx,
	core,
	stagingRoot,
}: createCommitOperationsFx.Props) {
	const fileSystem = yield* FileSystem.FileSystem;
	const path = yield* Path.Path;
	const childProcessSpawner = yield* ChildProcessSpawner;
	const providePlatformFx = <Value, Failure, Requirements>(
		effect: Effect.Effect<Value, Failure, Requirements>,
	) =>
		effect.pipe(
			Effect.provideService(FileSystem.FileSystem, fileSystem),
			Effect.provideService(Path.Path, path),
			Effect.provideService(ChildProcessSpawner, childProcessSpawner),
		);
	const stageFx = (source: string) =>
		Effect.gen(function* () {
			const directory = yield* fileSystem.makeTempDirectory({
				directory: stagingRoot,
			});
			const target = path.join(directory, path.basename(source));
			yield* fileSystem.copyFile(source, target);
			return target;
		});
	const assertRevisionFx = (
		state: LoadedProjectState,
		expected: number | undefined,
		operation: "upsert-resource" | "replace-resource" | "optimize-resources",
	) =>
		expected === undefined || state.project.revision === expected
			? Effect.void
			: Effect.fail(
					new ProjectRepositoryError({
						operation,
						reason: "revision-conflict",
						message: `Editor project ${state.project.projectId} changed from revision ${expected} to ${state.project.revision} before this write could commit.`,
					}),
				);
	const errorFn = (
		operation: "upsert-resource" | "replace-resource" | "optimize-resources",
		cause: unknown,
	) =>
		cause instanceof ProjectRepositoryError && cause.operation === operation
			? cause
			: new ProjectRepositoryError({
					operation,
					message:
						cause instanceof Error ? cause.message : "Native media preparation failed.",
					cause,
				});
	const upsertResourceFilesFx: Operations["upsertResourceFilesFx"] = ({
		projectId,
		expectedRevision,
		admitWriteFn,
		resources,
	}) =>
		operations.withPermits(1)(
			Effect.gen(function* () {
				const state = yield* readStateFx(projectId);
				yield* assertRevisionFx(state, expectedRevision, "upsert-resource");
				if (
					resources.length === 0 ||
					new Set(resources.map(({ uid }) => uid)).size !== resources.length
				)
					return yield* Effect.fail(new Error("Select distinct resources to import."));
				for (const resource of resources)
					if (state.project.resources.some(({ uid }) => uid === resource.uid))
						return yield* Effect.fail(
							new Error(`Resource ID ${resource.uid} already exists.`),
						);
				const prepared = yield* Effect.forEach(resources, (resource) =>
					stageFx(resource.path).pipe(
						Effect.map((source) => ({
							resource: {
								uid: resource.uid,
								type: resource.type,
								title: resource.title,
								size: resource.size,
								version: "pending",
							},
							source: {
								path: source,
							},
						})),
					),
				);
				if (admitWriteFn !== undefined && !admitWriteFn())
					return yield* Effect.fail(
						new ProjectRepositoryError({
							operation: "upsert-resource",
							message:
								"The open Editor project changed before Artwork import could commit.",
						}),
					);
				return yield* core.upsertResourceSourcesFx({
					projectId,
					...(expectedRevision === undefined
						? {}
						: {
								expectedRevision,
							}),
					resources: prepared,
				});
			}).pipe(Effect.mapError((cause) => errorFn("upsert-resource", cause))),
		);
	const replaceResourceFx: Operations["replaceResourceFx"] = (props) =>
		operations.withPermits(1)(
			providePlatformFx(
				Effect.scoped(
					Effect.gen(function* () {
						const resource = yield* Effect.try(() =>
							ProjectResourceReplacementSchema.parse(props.resource),
						);
						const file = ProjectResourceFileReplacementSchema.safeParse(resource);
						if (!file.success) return yield* core.replaceResourceFx(props);
						const state = yield* readStateFx(props.projectId);
						yield* assertRevisionFx(state, props.expectedRevision, "replace-resource");
						const previous = state.project.resources.find(
							({ uid }) => uid === props.resourceUid,
						);
						if (previous === undefined)
							return yield* Effect.fail(
								new Error(`Resource ${props.resourceUid} does not exist.`),
							);
						if (resource.uid !== previous.uid || resource.type !== previous.type)
							return yield* Effect.fail(
								new Error("Replacement must preserve its resource UID and type."),
							);
						const prepared = yield* match(file.data.type)
							.with("artwork", "image", (type) =>
								Effect.gen(function* () {
									const temporary = yield* fileSystem.makeTempDirectoryScoped();
									return yield* prepareVisualResourceFileFx({
										source: file.data.path,
										target: path.join(temporary, "replacement.avif"),
										uid: resource.uid,
										type,
									});
								}),
							)
							.with("music", "sfx", () =>
								validateOggOpusFileFx(file.data.path, resource.uid).pipe(
									Effect.map((size) => ({
										path: file.data.path,
										size,
									})),
								),
							)
							.exhaustive();
						const source = yield* stageFx(prepared.path);
						return yield* core.upsertResourceSourcesFx({
							projectId: props.projectId,
							expectedRevision: props.expectedRevision,
							resources: [
								{
									resource: {
										...previous,
										title: resource.title,
										size: prepared.size,
									},
									source: {
										path: source,
									},
								},
							],
						});
					}),
				),
			).pipe(Effect.mapError((cause) => errorFn("replace-resource", cause))),
		);
	const optimizeResourcesFx: Operations["optimizeResourcesFx"] = ({
		projectId,
		expectedRevision,
		resourceUids,
		type,
		onProgressFn,
	}) =>
		operations.withPermits(1)(
			providePlatformFx(
				Effect.scoped(
					Effect.gen(function* () {
						const state = yield* readStateFx(projectId);
						yield* assertRevisionFx(state, expectedRevision, "optimize-resources");
						const selected = new Set(resourceUids);
						if (selected.size === 0 || selected.size !== resourceUids.length)
							return yield* Effect.fail(
								new Error("Select distinct resources to optimize."),
							);
						const resources = state.project.resources.filter(({ uid }) =>
							selected.has(uid),
						);
						if (resources.length !== selected.size)
							return yield* Effect.fail(
								new Error("Selected resources do not exist in this project."),
							);
						if (resources.some((resource) => resource.type !== type))
							return yield* Effect.fail(
								new Error(
									`Only ${type} resources can be optimized by this operation.`,
								),
							);
						const temporary = yield* fileSystem.makeTempDirectoryScoped();
						let completedResourceCount = 0;
						const progressFx = (phase: "optimizing" | "saving") =>
							Effect.sync(() =>
								onProgressFn?.({
									completedResourceCount,
									totalResourceCount: resources.length,
									phase,
								}),
							);
						yield* progressFx("optimizing");
						const results = yield* Effect.forEach(
							resources,
							(resource) =>
								Effect.gen(function* () {
									const admitted = state.sources.find(
										({ identity }) => identity.resourceUid === resource.uid,
									);
									const source =
										admitted !== undefined && "path" in admitted.source
											? admitted.source.path
											: yield* state.paths.resourceFileFx(resource);
									const result = yield* optimizeOggOpusResourceFileFx(
										source,
										path.join(temporary, `${completedResourceCount}.ogg`),
										resource.uid,
									);
									completedResourceCount += 1;
									yield* progressFx("optimizing");
									return {
										...result,
										resource,
									};
								}),
							{
								concurrency: 1,
							},
						);
						yield* progressFx("saving");
						const changed = results.filter(({ changed }) => changed);
						const prepared = yield* Effect.forEach(changed, (result) =>
							stageFx(result.path).pipe(
								Effect.map((source) => ({
									resource: {
										...result.resource,
										size: result.optimizedBytes,
									} satisfies ProjectResourceSchema.Type,
									source: {
										path: source,
									},
								})),
							),
						);
						const project =
							prepared.length === 0
								? yield* core.readProjectFx(projectId)
								: yield* core.upsertResourceSourcesFx({
										projectId,
										expectedRevision,
										resources: prepared,
									});
						if (project === null)
							return yield* Effect.fail(
								new Error(`Editor project ${projectId} disappeared.`),
							);
						return {
							optimizedResourceCount: changed.length,
							originalBytes: results.reduce(
								(total, result) => total + result.originalBytes,
								0,
							),
							optimizedBytes: results.reduce(
								(total, result) => total + result.optimizedBytes,
								0,
							),
							processedResourceCount: results.length,
							project,
						};
					}),
				),
			).pipe(Effect.mapError((cause) => errorFn("optimize-resources", cause))),
		);
	return {
		upsertResourceFilesFx,
		replaceResourceFx,
		optimizeResourcesFx,
	} satisfies Operations;
});
