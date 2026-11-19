import { CliError, Command, Flag } from "effect/cli";
import { Console, Effect, FileSystem, Path } from "effect";
import { z } from "zod";
import { SerakkiVersionSchema } from "~/application-version/schema/SerakkiVersionSchema";
import { createFilesystemWriteFx } from "~/filesystem-write/fx/createFilesystemWriteFx";
import { GameProjectManifestFileName } from "~studio/game-config-source/constant/GameProjectManifestFileName";
import { ProjectSchema } from "~studio/game-config-source/schema/ProjectSchema";

// ProjectSchema owns admission; this write projection avoids materializing its defaults in authored data.
const StampSchema = z.looseObject({
	serakki: SerakkiVersionSchema,
});

const stampProjectsFx = Effect.fn("stampProjectsFx")(function* ({
	root,
	serakki,
}: {
	readonly root: string;
	readonly serakki: string;
}) {
	const version = yield* Effect.try({
		try: () => SerakkiVersionSchema.parse(serakki),
		catch: (cause) => cause,
	});
	const fileSystem = yield* FileSystem.FileSystem;
	const path = yield* Path.Path;
	const directory = yield* fileSystem.realPath(path.resolve(root));
	const filesystemWrite = yield* createFilesystemWriteFx();
	const candidates = [
		directory,
	];
	for (const entry of (yield* fileSystem.readDirectory(directory)).sort()) {
		const candidate = path.join(directory, entry);
		if ((yield* fileSystem.stat(candidate)).type === "Directory") candidates.push(candidate);
	}
	let stamped = 0;
	let unchanged = 0;
	let skipped = 0;
	for (const candidate of candidates) {
		const target = path.join(candidate, GameProjectManifestFileName);
		if (!(yield* fileSystem.exists(target))) continue;
		const lock = path.join(candidate, "studio.lock");
		yield* filesystemWrite.withLockFx(
			lock,
			Effect.gen(function* () {
				const validation = yield* Effect.gen(function* () {
					const source = yield* fileSystem.readFileString(target);
					return yield* Effect.try({
						try: () => {
							const project = StampSchema.parse(JSON.parse(source));
							ProjectSchema.parse(project);
							return project;
						},
						catch: (cause) => cause,
					});
				}).pipe(Effect.result);
				if (validation._tag === "Failure") {
					skipped += 1;
					yield* Console.warn(
						`Skipped ${candidate}: ${validation.failure instanceof Error ? validation.failure.message || validation.failure.name : String(validation.failure)}`,
					);
					return;
				}
				const project = validation.success;
				if (project.serakki === version) {
					unchanged += 1;
					yield* Console.log(`Unchanged ${candidate}: ${version}.`);
					return;
				}
				yield* filesystemWrite.replaceFileFx({
					lock,
					target,
					atomic: true,
					bytes: new TextEncoder().encode(
						`${JSON.stringify(
							{
								...project,
								serakki: version,
							},
							undefined,
							"\t",
						)}\n`,
					),
				});
				stamped += 1;
				yield* Console.log(`Stamped ${candidate}: ${project.serakki} → ${version}.`);
			}),
		);
	}
	yield* Console.log(`Stamped ${stamped}; unchanged ${unchanged}; skipped ${skipped}.`);
});

export const ProjectStampCommand = Command.make(
	"stamp",
	{
		root: Flag.Directory("root").pipe(
			Flag.withDefault("."),
			Flag.withDescription(
				"Inspect this directory and its immediate children for portable projects.",
			),
		),
		serakki: Flag.String("serakki").pipe(
			Flag.withDescription(
				"Any valid Serakki release version to stamp on schema-valid projects.",
			),
		),
	},
	(props) =>
		stampProjectsFx(props).pipe(
			Effect.mapError(
				(cause) =>
					new CliError.UserError({
						cause,
						userMessage:
							cause instanceof Error ? cause.message : "Project stamping failed.",
					}),
			),
		),
).pipe(
	Command.withDescription(
		"Validate project snapshots against the current Studio schema and stamp their Serakki writer version.",
	),
);
