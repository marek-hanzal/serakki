// long-file: 362 lines; native media commit operations: resource upsert, replacement and optimization share one staging root, platform services, revision guard and repository permit.
import { optimizeImportedVisualsFx } from "~studio/resource-authoring/fx/optimizeImportedVisualsFx";
import { Effect, Fiber, FileSystem, Path } from "effect";
import { isMatching, match, P } from "ts-pattern";

import type { createMemoryProjectRepositoryFx } from "~studio/project-authoring/fx/createMemoryProjectRepositoryFx";
import { ProjectRepositoryError } from "~studio/project-authoring/error/ProjectRepositoryError";
import type { OwnedStudioProjectRepository } from "~studio/project-authoring/type/OwnedStudioProjectRepository";
import { ProjectResourceReplacementSchema } from "~studio/project-authoring/schema/ProjectResourceReplacementSchema";
import { ProjectResourceFileReplacementSchema } from "~studio/project-authoring/schema/ProjectResourceFileReplacementSchema";
import { prepareVisualResourceFileFx } from "~studio/game-config-resource/fx/prepareVisualResourceFileFx";
import { validateOggOpusFileFx } from "~studio/game-config-resource/fx/validateOggOpusFileFx";
import type { LoadedProjectState } from "~studio/project-authoring/type/LoadedProjectState";
import { optimizeVisualResourceFx } from "~studio/game-config-resource/fx/optimizeVisualResourceFx";
import { withNodeImageProcessingFx } from "~studio/image-processing/fx/withNodeImageProcessingFx";
import type { ProjectRepository } from "~studio/project-authoring/service/ProjectRepository";
import { cloneProjectFn } from "~studio/project-authoring/fn/cloneProjectFn";
import type { MemoryProjectResource } from "~studio/project-resource/type/MemoryProjectResource";

type Operations = Pick<
	OwnedStudioProjectRepository,
	"upsertResourceFilesFx" | "replaceResourceFx" | "optimizeResourceFx"
>;

export namespace createCommitOperationsFx {
	export interface Props {
		readonly withPermitFx: <Value, Failure, Requirements>(
			effect: Effect.Effect<Value, Failure, Requirements>,
		) => Effect.Effect<Value, Failure, Requirements>;
		readonly readStateFx: (
			projectId: string,
		) => Effect.Effect<LoadedProjectState, ProjectRepositoryError>;
		readonly core: createMemoryProjectRepositoryFx.Repository;
		readonly stagingRoot: string;
	}
}

/** Native media preparation only. Shared memory operations own validation, revisions and publication. */
export const createCommitOperationsFx = Effect.fn("createCommitOperationsFx")(function* ({
	withPermitFx,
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
	const removeStageFx = (directory: string) =>
		fileSystem.remove(directory, {
			recursive: true,
			force: true,
		});
	const stageFx = (source: string) =>
		Effect.gen(function* () {
			const directory = yield* fileSystem.makeTempDirectory({
				directory: stagingRoot,
			});
			const target = path.join(directory, path.basename(source));
			yield* fileSystem
				.copyFile(source, target)
				.pipe(Effect.onError(() => removeStageFx(directory).pipe(Effect.ignore)));
			return target;
		});
	const readBodyFx = (body: MemoryProjectResource["source"]) =>
		match(body)
			.with(
				{
					url: P._,
				},
				() => Effect.fail(new Error("Native image source is unavailable.")),
			)
			.with(
				{
					path: P.select(),
				},
				(sourcePath) => fileSystem.readFile(sourcePath),
			)
			.with(
				{
					resource: {
						bytes: P.select(),
					},
				},
				(sourceBytes) => Effect.succeed(sourceBytes),
			)
			.exhaustive();
	const optimizeFx: NonNullable<ProjectRepository.Service["optimizeResourceFx"]> = (props) =>
		Effect.gen(function* () {
			const state = yield* readStateFx(props.projectId);
			const resource = state.project.resources.find(({ uid }) => uid === props.resourceUid);
			const admitted = state.sources.find(
				({ identity }) => identity.resourceUid === props.resourceUid,
			);
			const source = admitted?.source;
			if (
				source === undefined ||
				!isMatching(
					{
						version: props.expectedVersion,
						type: P.union("artwork", "image"),
					},
					resource,
				)
			)
				return yield* Effect.fail(
					new Error("The visual resource changed before optimization."),
				);
			// Every Studio source write resets the pack to the source, so a pack of another size is
			// already optimized; a pack replaced outside Studio is kept rather than repaired.
			if (resource.pack !== undefined && resource.pack.size !== resource.size)
				return cloneProjectFn(state.project);
			const pack = yield* optimizeVisualResourceFx({
				bytes: yield* readBodyFx(source),
				type: resource.type,
			}).pipe(
				withNodeImageProcessingFx,
				Effect.forkChild,
				Effect.flatMap(Fiber.join),
				Effect.uninterruptible,
			);
			// An unchanged pack publishes nothing: no pack version, revision or autosave write.
			if (admitted?.pack !== undefined) {
				const current = yield* readBodyFx(admitted.pack);
				if (
					current.byteLength === pack.byteLength &&
					current.every((byte, index) => byte === pack[index])
				)
					return cloneProjectFn(state.project);
			}
			// Native previews must serve accepted pack bytes before autosave reaches the project file.
			const directory = yield* fileSystem.makeTempDirectory({
				directory: stagingRoot,
			});
			const target = path.join(directory, "pack.avif");
			yield* fileSystem.writeFile(target, pack);
			return yield* core.upsertResourcePackFx({
				...props,
				expectedSource: source,
				pack: {
					size: pack.byteLength,
					source: {
						path: target,
					},
				},
			});
		}).pipe(
			Effect.mapError(
				(cause) =>
					new ProjectRepositoryError({
						operation: "optimize-resource",
						message:
							cause instanceof Error ? cause.message : "Image optimization failed.",
						cause,
					}),
			),
		);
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
						message: `Studio project ${state.project.projectId} changed from revision ${expected} to ${state.project.revision} before this write could commit.`,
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
		withPermitFx(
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
								"The open Studio project changed before Artwork import could commit.",
						}),
					);
				const saved = yield* core.upsertResourceSourcesFx({
					projectId,
					...(expectedRevision === undefined
						? {}
						: {
								expectedRevision,
							}),
					resources: prepared,
				});
				return yield* optimizeImportedVisualsFx({
					project: saved,
					resourceUids: resources.map(({ uid }) => uid),
					optimizeFx,
					readProjectFx: core.readProjectFx,
				});
			}).pipe(Effect.mapError((cause) => errorFn("upsert-resource", cause))),
		);
	const replaceResourceFx: Operations["replaceResourceFx"] = (props) =>
		withPermitFx(
			providePlatformFx(
				Effect.scoped(
					Effect.gen(function* () {
						const readRejectionFn = () =>
							props.admitWriteFn === undefined || props.admitWriteFn()
								? undefined
								: new ProjectRepositoryError({
										operation: "replace-resource",
										reason: "snapshot-conflict",
										message:
											"The open Studio project changed before Artwork replacement could commit.",
									});
						const assertAdmittedFx = Effect.suspend(() => {
							const rejection = readRejectionFn();
							return rejection === undefined ? Effect.void : Effect.fail(rejection);
						});
						const resource = yield* Effect.try(() =>
							ProjectResourceReplacementSchema.parse(props.resource),
						);
						const file = ProjectResourceFileReplacementSchema.safeParse(resource);
						if (!file.success)
							return yield* assertAdmittedFx.pipe(
								Effect.andThen(core.replaceResourceFx(props)),
							);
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
							.with("material", () =>
								Effect.fail(
									new Error(
										"Prepared Material resources are owned by Material Save.",
									),
								),
							)
							.exhaustive();
						let published = false;
						const source = yield* Effect.acquireRelease(
							stageFx(prepared.path),
							(target) =>
								published
									? Effect.void
									: removeStageFx(path.dirname(target)).pipe(Effect.orDie),
						);
						yield* assertAdmittedFx;
						const saved = yield* core.upsertResourceSourcesFx({
							projectId: props.projectId,
							expectedRevision: props.expectedRevision,
							admitPublicationFn: () => {
								const rejection = readRejectionFn();
								// Once published, the repository owns this staged source through Optimize.
								published = rejection === undefined;
								return rejection;
							},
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
						return yield* optimizeImportedVisualsFx({
							project: saved,
							resourceUids: [
								props.resourceUid,
							],
							optimizeFx,
							readProjectFx: core.readProjectFx,
						});
					}),
				),
			).pipe(Effect.mapError((cause) => errorFn("replace-resource", cause))),
		);
	return {
		upsertResourceFilesFx,
		replaceResourceFx,
		optimizeResourceFx: (props) => withPermitFx(optimizeFx(props)),
	} satisfies Operations;
});
