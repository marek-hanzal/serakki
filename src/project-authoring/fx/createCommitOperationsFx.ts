import { Effect, FileSystem, Path, type Semaphore } from "effect";
import { match } from "ts-pattern";

import type { createMemoryProjectRepositoryFx } from "~/project-authoring/fx/createMemoryProjectRepositoryFx";
import { ProjectRepositoryError } from "~/project-authoring/error/ProjectRepositoryError";
import type { OwnedEditorProjectRepository } from "~/project-authoring/type/OwnedEditorProjectRepository";
import { ProjectResourceReplacementSchema } from "~/project-authoring/schema/ProjectResourceReplacementSchema";
import { ProjectResourceFileReplacementSchema } from "~/project-authoring/schema/ProjectResourceFileReplacementSchema";
import { prepareVisualResourceFileFx } from "~/game-config-resource/fx/prepareVisualResourceFileFx";
import { validateOggOpusFileFx } from "~/game-config-resource/fx/validateOggOpusFileFx";
import type { LoadedProjectState } from "~/project-authoring/type/LoadedProjectState";

type Operations = Pick<OwnedEditorProjectRepository, "upsertResourceFilesFx" | "replaceResourceFx">;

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
	const providePlatformFx = <Value, Failure, Requirements>(
		effect: Effect.Effect<Value, Failure, Requirements>,
	) =>
		effect.pipe(
			Effect.provideService(FileSystem.FileSystem, fileSystem),
			Effect.provideService(Path.Path, path),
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
		operation: "upsert-resource" | "replace-resource",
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
	const errorFn = (operation: "upsert-resource" | "replace-resource", cause: unknown) =>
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
	return {
		upsertResourceFilesFx,
		replaceResourceFx,
	} satisfies Operations;
});
