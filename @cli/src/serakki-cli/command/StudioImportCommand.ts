import { basename, resolve } from "node:path";
import { Console, Effect } from "effect";
import { CliError, Command, Flag } from "effect/cli";

import { resolveStudioUserDataPathsFx } from "~studio/application-data/fx/resolveStudioUserDataPathsFx";
import { OpaqueIdSchema } from "~/game-value/schema/OpaqueIdSchema";
import { createFilesystemStudioProjectRepositoryFx } from "~studio/project-authoring/fx/createFilesystemStudioProjectRepositoryFx";
import { importStudioSelectedResourceFilesFx } from "~studio/resource-authoring/fx/importStudioSelectedResourceFilesFx";
import { requestStudioCliResourceFx } from "~studio/resource-authoring/fx/requestStudioCliResourceFx";
import { StudioCliImportResultSchema } from "~studio/resource-authoring/schema/StudioCliImportResultSchema";
import { ResourceImportLimit } from "~studio/resource-authoring/constant/ResourceImportLimit";
import type { StudioCliImportSchema } from "~studio/resource-authoring/schema/StudioCliImportSchema";

const toUserErrorFn = (cause: unknown) =>
	new CliError.UserError({
		cause,
		userMessage: cause instanceof Error ? cause.message : "Studio resource import failed.",
	});

const importFilesFx = Effect.fn("importStudioFilesCliFx")(function* ({
	files,
	projectId: candidate,
	type,
}: {
	readonly files: ReadonlyArray<string>;
	readonly projectId: string;
	readonly type: StudioCliImportSchema.Type["type"];
}) {
	if (files.length > ResourceImportLimit)
		return yield* Effect.fail(
			new Error(`Select at most ${ResourceImportLimit} files to import.`),
		);
	const projectId = yield* Effect.try({
		try: () => OpaqueIdSchema.parse(candidate),
		catch: (cause) => cause,
	});
	const paths = yield* resolveStudioUserDataPathsFx();
	const request = {
		files: files.map((file) => ({
			name: basename(file),
			path: resolve(file),
		})),
		projectId,
		type,
	};
	const live = yield* requestStudioCliResourceFx({
		runtimeMetadataPath: paths.runtime,
		request,
		resultSchema: StudioCliImportResultSchema,
	});
	if (live !== null) {
		yield* Console.log(live.resources.map(({ uid, title }) => `${title}\t${uid}`).join("\n"));
		return;
	}
	return yield* Effect.scoped(
		Effect.gen(function* () {
			const repository = yield* Effect.acquireRelease(
				createFilesystemStudioProjectRepositoryFx({
					catalogPath: paths.catalog,
					projectsRoot: paths.projects,
				}),
				(repository) => repository.closeFx,
			);
			const imported = yield* importStudioSelectedResourceFilesFx({
				...request,
				repository,
			});
			yield* repository.awaitProjectIdleFx(projectId);
			yield* Console.log(
				imported.resources.map(({ uid, title }) => `${title}\t${uid}`).join("\n"),
			);
		}),
	);
});

const importTypeCommandFn = (type: StudioCliImportSchema.Type["type"]) =>
	Command.make(
		type,
		{
			projectId: Flag.String("project-id").pipe(
				Flag.withDescription("Exact ID of the target Studio project from project list."),
			),
			files: Flag.String("file").pipe(
				Flag.atLeast(1),
				Flag.withDescription("Source file to import; repeat --file for multiple files."),
			),
		},
		({ projectId, files }) =>
			importFilesFx({
				files,
				projectId,
				type,
			}).pipe(Effect.mapError(toUserErrorFn)),
	).pipe(
		Command.withDescription(
			`Import up to ${ResourceImportLimit} PNG, WebP or AVIF files; PNG/WebP become lossless AVIF.${type === "artwork" ? " Artwork must be square." : ""}`,
		),
	);

export const StudioImportCommand = Command.make("import")
	.pipe(
		Command.withSubcommands([
			importTypeCommandFn("artwork"),
			importTypeCommandFn("image"),
		]),
	)
	.pipe(
		Command.withDescription(
			"Import local Artwork and Images into a Studio project by project ID.",
		),
	);
