import type { ProjectPayloadSchema } from "~/project-authoring/schema/ProjectPayloadSchema";
import { RuntimeIdentityFx } from "~/runtime-identity/context/RuntimeIdentityFx";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Effect } from "effect";
import { match, P } from "ts-pattern";

import { validateOggOpusFileFx } from "~/game-config-resource/fx/validateOggOpusFileFx";
import { withNodeImageProcessingFx } from "~/image-processing/fx/withNodeImageProcessingFx";
import { ResourceImportLimit } from "~/resource-authoring/constant/ResourceImportLimit";
import { readResourceImportTitleFn } from "~/resource-authoring/fn/readResourceImportTitleFn";
import { prepareVisualResourceFileFx } from "~/game-config-resource/fx/prepareVisualResourceFileFx";
import { ProjectRepositoryError } from "~/project-authoring/error/ProjectRepositoryError";
import type { OwnedStudioProjectRepository } from "~/project-authoring/type/OwnedStudioProjectRepository";

const failFn = (message: string, cause?: unknown) =>
	new ProjectRepositoryError({
		operation: "upsert-resource",
		message,
		cause,
	});

export namespace importStudioSelectedResourceFilesFx {
	export interface Props {
		readonly files: ReadonlyArray<{
			readonly name: string;
			readonly path: string;
		}>;
		readonly expectedRevision?: number;
		readonly admitWriteFn?: () => boolean;
		readonly projectId: string;
		readonly repository: OwnedStudioProjectRepository;
		readonly type: "artwork" | "image" | "music" | "sfx";
	}

	export interface Result<Type extends Props["type"] = Props["type"]> {
		readonly project: ProjectPayloadSchema.Type;
		readonly resources: ReadonlyArray<{
			readonly uid: string;
			readonly type: Type;
			readonly title: string;
			readonly path: string;
			readonly size: number;
		}>;
	}
}

const prepareVisualFilesFx = Effect.fn("prepareVisualFilesFx")(
	function* (
		{
			files,
			type,
		}: Pick<importStudioSelectedResourceFilesFx.Props, "files"> & {
			readonly type: "artwork" | "image";
		},
		temporaryRoot: string,
	) {
		return yield* Effect.forEach(
			files,
			(file, index) =>
				Effect.gen(function* () {
					const uid = yield* yield* RuntimeIdentityFx;
					const prepared = yield* prepareVisualResourceFileFx({
						source: file.path,
						target: join(temporaryRoot, `${index}.avif`),
						uid,
						type,
					}).pipe(Effect.mapError((cause) => failFn(cause.message, cause)));
					return {
						uid,
						type,
						title: readResourceImportTitleFn(file.name),
						path: prepared.path,
						size: prepared.size,
					};
				}),
			{
				concurrency: 2,
			},
		);
	},
	withNodeImageProcessingFx,
	Effect.mapError((cause) => failFn(cause.message, cause)),
);

const prepareAudioFilesFx = Effect.fn("prepareAudioFilesFx")(function* ({
	files,
	type,
}: Pick<importStudioSelectedResourceFilesFx.Props, "files"> & {
	readonly type: "music" | "sfx";
}) {
	return yield* Effect.forEach(
		files,
		(file) =>
			Effect.gen(function* () {
				const uid = yield* yield* RuntimeIdentityFx;
				const size = yield* validateOggOpusFileFx(file.path, uid).pipe(
					Effect.mapError((cause) =>
						failFn(
							"Audio must be converted to Ogg/Opus in the Studio before upload.",
							cause,
						),
					),
				);
				return {
					uid,
					type,
					title: readResourceImportTitleFn(file.name),
					path: file.path,
					size,
				};
			}),
		{
			concurrency: 1,
		},
	);
});

/** Native uploads admit prepared audio; conversion belongs to the Studio renderer. */
export function importStudioSelectedResourceFilesFx(
	props: importStudioSelectedResourceFilesFx.Props & {
		readonly type: "artwork" | "image";
	},
): Effect.Effect<
	importStudioSelectedResourceFilesFx.Result<"artwork" | "image">,
	ProjectRepositoryError
>;
export function importStudioSelectedResourceFilesFx(
	props: importStudioSelectedResourceFilesFx.Props,
): Effect.Effect<importStudioSelectedResourceFilesFx.Result, ProjectRepositoryError>;
export function importStudioSelectedResourceFilesFx(
	props: importStudioSelectedResourceFilesFx.Props,
): Effect.Effect<importStudioSelectedResourceFilesFx.Result, ProjectRepositoryError> {
	return Effect.gen(function* () {
		if (props.files.length > ResourceImportLimit)
			return yield* Effect.fail(
				failFn(`Select at most ${ResourceImportLimit} files to import.`),
			);
		if (props.files.length === 0)
			return yield* Effect.fail(failFn("Select at least one resource to import."));
		const project = yield* props.repository.readProjectFx(props.projectId);
		if (project === null)
			return yield* Effect.fail(failFn(`Studio project ${props.projectId} does not exist.`));
		const { type } = props;
		return yield* Effect.acquireUseRelease(
			Effect.tryPromise({
				try: () => mkdtemp(join(tmpdir(), "serakki-resource-import-")),
				catch: (cause) =>
					failFn("Resource import could not create temporary output.", cause),
			}),
			(temporaryRoot) =>
				Effect.gen(function* () {
					const resources = yield* match(type)
						.with(P.union("artwork", "image"), (type) =>
							prepareVisualFilesFx(
								{
									files: props.files,
									type,
								},
								temporaryRoot,
							),
						)
						.with(P.union("music", "sfx"), (type) =>
							prepareAudioFilesFx({
								files: props.files,
								type,
							}),
						)
						.exhaustive();
					const saved = yield* props.repository.upsertResourceFilesFx({
						expectedRevision: props.expectedRevision,
						admitWriteFn: props.admitWriteFn,
						projectId: props.projectId,
						resources,
					});
					return {
						project: saved,
						resources,
					};
				}),
			(temporaryRoot) =>
				Effect.tryPromise({
					try: () =>
						rm(temporaryRoot, {
							force: true,
							recursive: true,
						}),
					catch: (cause) => cause,
				}).pipe(Effect.ignore),
		);
	}).pipe(Effect.withSpan("importStudioSelectedResourceFilesFx"));
}
