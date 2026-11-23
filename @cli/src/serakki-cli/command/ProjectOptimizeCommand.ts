import { CliError, Command, Flag } from "effect/cli";
import { Console, Effect, FileSystem, Path } from "effect";
import { createFilesystemStudioProjectRepositoryFx } from "~studio/project-authoring/fx/createFilesystemStudioProjectRepositoryFx";
import { withNodeImageProcessingFx } from "~studio/image-processing/fx/withNodeImageProcessingFx";
import type { ProjectPayloadSchema } from "~studio/project-authoring/schema/ProjectPayloadSchema";

const readPackBytesFn = (project: ProjectPayloadSchema.Type) =>
	project.resources.reduce((total, { pack }) => total + (pack?.size ?? 0), 0);

/** Prefixes the failing subject so a multi-project run names what failed. */
const nameFailureFn = (subject: string) => (cause: unknown) =>
	new Error(`${subject}: ${cause instanceof Error ? cause.message : "Optimization failed."}`, {
		cause,
	});

/**
 * Studio's native repository owns Optimize, revision and persistence; a private catalog opens the
 * portable directory without registering it with any Studio. One image worker batch serves every
 * resource instead of each Optimize starting its own.
 */
const optimizeProjectFx = Effect.fn("optimizeProjectFx")(function* (root: string) {
	const fileSystem = yield* FileSystem.FileSystem;
	const path = yield* Path.Path;
	const catalog = yield* fileSystem.makeTempDirectoryScoped();
	const repository = yield* Effect.acquireRelease(
		createFilesystemStudioProjectRepositoryFx({
			catalogPath: path.join(catalog, "projects.json"),
			projectsRoot: path.join(catalog, "projects"),
		}),
		(repository) => repository.closeFx,
	);
	const optimizeResourceFx = repository.optimizeResourceFx;
	if (optimizeResourceFx === undefined)
		return yield* Effect.die(new Error("The native Studio repository has no Optimize."));
	const opened = yield* repository.openProjectFx({
		root,
	});
	const visuals = opened.resources.filter(
		({ type }) => type === "artwork" || type === "image",
	);
	let project = opened;
	for (const resource of visuals)
		project = yield* optimizeResourceFx({
			projectId: opened.projectId,
			resourceUid: resource.uid,
			expectedVersion: resource.version,
		}).pipe(Effect.mapError(nameFailureFn(`Resource ${resource.uid}`)));
	yield* repository.awaitProjectIdleFx(opened.projectId);
	const replaced = visuals.filter(
		({ uid, pack }) =>
			project.resources.find((resource) => resource.uid === uid)?.pack?.version !==
			pack?.version,
	).length;
	yield* Console.log(
		`Optimized ${root}: checked ${visuals.length}; replaced ${replaced}; packs ${readPackBytesFn(opened)} → ${readPackBytesFn(project)} bytes.`,
	);
}, withNodeImageProcessingFx, Effect.scoped);

export const ProjectOptimizeCommand = Command.make(
	"optimize",
	{
		projects: Flag.Directory("project").pipe(
			Flag.atLeast(1),
			Flag.withDescription(
				"Portable project directory to optimize; repeat for multiple projects.",
			),
		),
	},
	({ projects }) =>
		Effect.forEach(projects, (root) =>
			optimizeProjectFx(root).pipe(Effect.mapError(nameFailureFn(root))),
		).pipe(
			Effect.mapError(
				(cause) =>
					new CliError.UserError({
						cause,
						userMessage: cause.message,
					}),
			),
		),
).pipe(
	Command.withDescription(
		"Rebuild every Artwork and Image pack from its original exactly as Studio Optimize does, under the Studio project lock. Unchanged packs are kept and leave the project revision unchanged. Stop Studio writes to the project first, then Refresh it in Studio.",
	),
);
