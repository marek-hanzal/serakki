import { createId } from "@paralleldrive/cuid2";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import { Effect } from "effect";
import type { ChildProcessSpawner } from "effect/process/ChildProcessSpawner";

import { prepareEditorAudioFileFx } from "~/audio-authoring/fx/prepareEditorAudioFileFx";
import { validateArtworkAvifFileFx } from "~/game-config-resource/fx/validateArtworkAvifFileFx";
import { prepareVisualResourceFileFx } from "~/game-config-resource/fx/prepareVisualResourceFileFx";
import { ProjectRepositoryError } from "~/project-authoring/error/ProjectRepositoryError";
import type { OwnedEditorProjectRepository } from "~/project-authoring/service/EditorProjectServiceOwnership";
import type { Project } from "~/project-authoring/type/Project";

const failFn = (message: string, cause?: unknown) =>
	new ProjectRepositoryError({
		operation: "upsert-resource",
		message,
		cause,
	});

const titleFromFilenameFn = (filename: string) =>
	basename(filename)
		.replace(/\.[^.]*$/, "")
		.replace(/([\p{Ll}\d])([\p{Lu}])/gu, "$1 $2")
		.replace(/([\p{Lu}])([\p{Lu}][\p{Ll}])/gu, "$1 $2")
		.replace(/[_.-]+/g, " ")
		.trim()
		.split(/\s+/u)
		.map((word) => `${word.charAt(0).toLocaleUpperCase()}${word.slice(1)}`)
		.join(" ");

export namespace importEditorSelectedResourceFilesFx {
	export interface Props {
		readonly files: ReadonlyArray<{
			readonly name: string;
			readonly path: string;
		}>;
		readonly expectedRevision?: number;
		readonly admitWriteFn?: () => boolean;
		readonly projectId: string;
		readonly repository: OwnedEditorProjectRepository;
		readonly type: "artwork" | "image" | "music" | "sfx";
	}

	export interface Result<Type extends Props["type"] = Props["type"]> {
		readonly project: Project;
		readonly resources: ReadonlyArray<{
			readonly uid: string;
			readonly type: Type;
			readonly title: string;
			readonly path: string;
			readonly size: number;
		}>;
	}
}

const prepareVisualFilesFx = Effect.fn("prepareVisualFilesFx")(function* (
	{
		files,
		type,
	}: Pick<importEditorSelectedResourceFilesFx.Props, "files"> & {
		readonly type: "artwork" | "image";
	},
	temporaryRoot: string,
) {
	return yield* Effect.forEach(
		files,
		(file, index) =>
			Effect.gen(function* () {
				if (!/\.(?:png|webp|avif)$/i.test(file.name))
					return yield* Effect.fail(
						failFn(`${type} ${file.name} must be a PNG, WebP or AVIF.`),
					);
				const uid = createId();
				const prepared = yield* prepareVisualResourceFileFx({
					source: file.path,
					target: join(temporaryRoot, `${index}.avif`),
					uid,
				}).pipe(Effect.mapError((cause) => failFn(cause.message, cause)));
				if (type === "artwork")
					yield* validateArtworkAvifFileFx(prepared.path, uid).pipe(
						Effect.mapError((cause) => failFn(cause.message, cause)),
					);
				return {
					uid,
					type,
					title: titleFromFilenameFn(file.name),
					path: prepared.path,
					size: prepared.size,
				};
			}),
		{
			concurrency: 4,
		},
	);
});

const prepareAudioFilesFx = Effect.fn("prepareAudioFilesFx")(function* (
	{
		files,
		type,
	}: Pick<importEditorSelectedResourceFilesFx.Props, "files"> & {
		readonly type: "music" | "sfx";
	},
	temporaryRoot: string,
) {
	return yield* Effect.forEach(
		files,
		(file, index) =>
			Effect.gen(function* () {
				const uid = createId();
				const prepared = yield* prepareEditorAudioFileFx({
					uid,
					source: file.path,
					target: join(temporaryRoot, `${index}.ogg`),
				}).pipe(Effect.mapError((cause) => failFn(cause.message, cause)));
				return {
					uid,
					type,
					title: titleFromFilenameFn(file.name),
					path: prepared.path,
					size: prepared.size,
				};
			}),
		{
			concurrency: 1,
		},
	);
});

/** Visual imports have no native process capability; only audio preparation starts FFmpeg. */
export function importEditorSelectedResourceFilesFx(
	props: importEditorSelectedResourceFilesFx.Props & {
		readonly type: "artwork" | "image";
	},
): Effect.Effect<
	importEditorSelectedResourceFilesFx.Result<"artwork" | "image">,
	ProjectRepositoryError
>;
export function importEditorSelectedResourceFilesFx(
	props: importEditorSelectedResourceFilesFx.Props,
): Effect.Effect<
	importEditorSelectedResourceFilesFx.Result,
	ProjectRepositoryError,
	ChildProcessSpawner
>;
export function importEditorSelectedResourceFilesFx(
	props: importEditorSelectedResourceFilesFx.Props,
): Effect.Effect<
	importEditorSelectedResourceFilesFx.Result,
	ProjectRepositoryError,
	ChildProcessSpawner
> {
	return Effect.gen(function* () {
		if (props.files.length === 0)
			return yield* Effect.fail(failFn("Select at least one resource to import."));
		const project = yield* props.repository.readProjectFx(props.projectId);
		if (project === null)
			return yield* Effect.fail(failFn(`Editor project ${props.projectId} does not exist.`));
		const { type } = props;
		const temporaryRoot = yield* Effect.tryPromise({
			try: () => mkdtemp(join(tmpdir(), "serakki-resource-import-")),
			catch: (cause) => failFn("Resource import could not create temporary output.", cause),
		});
		return yield* Effect.gen(function* () {
			const resources = yield* type === "artwork" || type === "image"
				? prepareVisualFilesFx(
						{
							files: props.files,
							type,
						},
						temporaryRoot,
					)
				: prepareAudioFilesFx(
						{
							files: props.files,
							type,
						},
						temporaryRoot,
					);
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
		}).pipe(
			Effect.ensuring(
				Effect.promise(() =>
					rm(temporaryRoot, {
						force: true,
						recursive: true,
					}),
				).pipe(Effect.ignore),
			),
		);
	}).pipe(Effect.withSpan("importEditorSelectedResourceFilesFx"));
}
