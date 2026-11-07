import { optimizeImportedVisualsFx } from "./optimizeImportedVisualsFx";
import { RuntimeIdentityFx } from "~/runtime-identity/context/RuntimeIdentityFx";
import { Effect } from "effect";
import { match, P } from "ts-pattern";
import { prepareVisualResourceFx } from "~/game-config-resource/fx/prepareVisualResourceFx";
import { withBrowserImageProcessingFx } from "~/image-processing/fx/withBrowserImageProcessingFx";
import { ProjectRepositoryError } from "~/project-authoring/error/ProjectRepositoryError";
import { type createRemoteProjectRepositoryFx } from "~/project-authoring/fx/createRemoteProjectRepositoryFx";
import { ResourceImportLimit } from "~/resource-authoring/constant/ResourceImportLimit";
import { readResourceImportTitleFn } from "~/resource-authoring/fn/readResourceImportTitleFn";
import { type StudioResourceFiles } from "~/resource-authoring/service/StudioResourceFiles";
import { type ResourceTypeSchema } from "~/game-config-resource/schema/ResourceTypeSchema";
import { hasOggOpusHeadersFn } from "~/game-config-resource/fn/hasOggOpusHeadersFn";
const errorFn = (operation: "upsert-resource" | "replace-resource", cause: unknown) =>
	cause instanceof ProjectRepositoryError
		? cause
		: new ProjectRepositoryError({
				operation,
				message: cause instanceof Error ? cause.message : "Resource import failed.",
				cause,
			});

/** Browser imports enter the canonical repository as bytes; its existing autosave owns S3 persistence. */
export const createBrowserStudioResourceFilesFx = Effect.fn("createBrowserStudioResourceFilesFx")(
	function* (
		repository: Pick<
			createRemoteProjectRepositoryFx.Repository,
			"readProjectFx" | "upsertResourceSourcesFx" | "optimizeResourceFx"
		>,
	) {
		const prepareFx = (
			file: File,
			uid: string,
			type: Exclude<ResourceTypeSchema.Type, "material">,
			title: string,
		) =>
			Effect.gen(function* () {
				const input = yield* Effect.tryPromise(() => file.arrayBuffer());
				const source = new Uint8Array(input);
				const bytes = yield* match(type)
					.with(P.union("artwork", "image"), (type) =>
						prepareVisualResourceFx({
							bytes: source,
							name: file.name,
							uid,
							type,
						}),
					)
					.with(P.union("music", "sfx"), () =>
						hasOggOpusHeadersFn(source)
							? Effect.succeed(source)
							: Effect.fail(
									new Error(
										"Audio must be converted to Ogg/Opus in the Studio before upload.",
									),
								),
					)
					.exhaustive();
				return {
					resource: {
						uid,
						type,
						title,
						size: bytes.byteLength,
						version: "pending",
					},
					source: {
						resource: {
							uid,
							type,
							bytes,
						},
					},
				};
			});
		return {
			importResourcesFx: (props) =>
				Effect.gen(function* () {
					if (props.files.length === 0 || props.files.length > ResourceImportLimit)
						return yield* Effect.fail(
							new Error(
								`Select between 1 and ${ResourceImportLimit} files to import.`,
							),
						);
					const type = props.type;
					const project = yield* repository.readProjectFx(props.projectId);
					if (project === null)
						return yield* Effect.fail(
							new Error(`Studio project ${props.projectId} does not exist.`),
						);
					const resources = yield* Effect.forEach(
						props.files,
						(file) =>
							Effect.gen(function* () {
								return yield* prepareFx(
									file,
									yield* yield* RuntimeIdentityFx,
									type,
									readResourceImportTitleFn(file.name),
								);
							}),
						{
							concurrency: match(type)
								.with(P.union("artwork", "image"), () => 2)
								.otherwise(() => 1),
						},
					).pipe(withBrowserImageProcessingFx);
					const saved = yield* repository
						.upsertResourceSourcesFx({
							projectId: props.projectId,
							expectedRevision: project.revision,
							resources,
						})
						.pipe(Effect.uninterruptible);
					return {
						project: yield* optimizeImportedVisualsFx({
							project: saved,
							resourceUids: resources.map(({ resource }) => resource.uid),
							optimizeFx: repository.optimizeResourceFx,
							readProjectFx: repository.readProjectFx,
						}),
						resourceUids: resources.map(({ resource }) => resource.uid),
					};
				}).pipe(Effect.mapError((cause) => errorFn("upsert-resource", cause))),
			replaceResourceFx: (props) =>
				Effect.gen(function* () {
					const project = yield* repository.readProjectFx(props.projectId);
					const existing = project?.resources.find(
						({ uid }) => uid === props.resourceUid,
					);
					if (existing?.type !== props.type)
						return yield* Effect.fail(
							new Error(`Resource ${props.resourceUid} does not exist.`),
						);
					const resource = yield* prepareFx(
						props.file,
						props.resourceUid,
						props.type,
						props.title,
					).pipe(withBrowserImageProcessingFx);
					const saved = yield* repository
						.upsertResourceSourcesFx({
							projectId: props.projectId,
							expectedRevision: props.expectedRevision,
							resources: [
								resource,
							],
						})
						.pipe(Effect.uninterruptible);
					return yield* optimizeImportedVisualsFx({
						project: saved,
						resourceUids: [
							props.resourceUid,
						],
						optimizeFx: repository.optimizeResourceFx,
						readProjectFx: repository.readProjectFx,
					});
				}).pipe(Effect.mapError((cause) => errorFn("replace-resource", cause))),
		} satisfies StudioResourceFiles.Service;
	},
);
