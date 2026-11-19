import { readProjectOwnedUidsFn } from "~studio/game-config-source/fn/readProjectOwnedUidsFn";
import { allocateProjectUidFx } from "~studio/project-authoring/fx/allocateProjectUidFx";
import type { ProjectPayloadSchema } from "~studio/project-authoring/schema/ProjectPayloadSchema";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Effect } from "effect";
import { match, P } from "ts-pattern";

import { validateOggOpusFileFx } from "~studio/game-config-resource/fx/validateOggOpusFileFx";
import { withNodeImageProcessingFx } from "~studio/image-processing/fx/withNodeImageProcessingFx";
import { ResourceImportLimit } from "~studio/resource-authoring/constant/ResourceImportLimit";
import { readResourceImportTitleFn } from "~studio/resource-authoring/fn/readResourceImportTitleFn";
import { prepareVisualResourceFileFx } from "~studio/game-config-resource/fx/prepareVisualResourceFileFx";
import { ProjectRepositoryError } from "~studio/project-authoring/error/ProjectRepositoryError";
import type { OwnedStudioProjectRepository } from "~studio/project-authoring/type/OwnedStudioProjectRepository";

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

	export interface Result {
		readonly project: ProjectPayloadSchema.Type;
		readonly resources: ReadonlyArray<{
			readonly uid: number;
			readonly title: string;
		}>;
	}
}

const prepareVisualFilesFx = Effect.fn("prepareVisualFilesFx")(
	function* (
		{
			files,
			uids,
			type,
		}: Pick<importStudioSelectedResourceFilesFx.Props, "files"> & {
			readonly type: "artwork" | "image";
			readonly uids: readonly number[];
		},
		temporaryRoot: string,
	) {
		return yield* Effect.forEach(
			files,
			(file, index) =>
				Effect.gen(function* () {
					const uid = uids[index];
					if (uid === undefined)
						return yield* Effect.die("Resource import omitted a generated UID.");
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
	uids,
	type,
}: Pick<importStudioSelectedResourceFilesFx.Props, "files"> & {
	readonly type: "music" | "sfx";
	readonly uids: readonly number[];
}) {
	return yield* Effect.forEach(
		files,
		(file, index) =>
			Effect.gen(function* () {
				const uid = uids[index];
				if (uid === undefined)
					return yield* Effect.die("Resource import omitted a generated UID.");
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
		const occupied = new Set(
			readProjectOwnedUidsFn(
				project.config,
				project.resources.map(({ uid }) => uid),
			),
		);
		const uids: number[] = [];
		for (let index = 0; index < props.files.length; index++) {
			const uid = yield* allocateProjectUidFx(occupied);
			occupied.add(uid);
			uids.push(uid);
		}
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
									uids,
									type,
								},
								temporaryRoot,
							),
						)
						.with(P.union("music", "sfx"), (type) =>
							prepareAudioFilesFx({
								files: props.files,
								uids,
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
						resources: resources.map(({ uid, title }) => ({
							uid,
							title,
						})),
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
