import { Effect, FileSystem, Path } from "effect";
import { z } from "zod";

// These projections admit only the version fields this maintenance step owns.
const PackageVersionSchema = z.looseObject({
	version: z.string(),
});
const PackageLockVersionSchema = z.looseObject({
	version: z.string(),
	packages: z.looseObject({
		"": PackageVersionSchema,
	}),
});

export namespace writeRepositoryVersionFx {
	export interface Props {
		readonly repository: string;
		readonly project?: string;
	}
}

/** Verifies npm's completed version write before atomically stamping one optional project. */
export const writeRepositoryVersionFx = Effect.fn("writeRepositoryVersionFx")(function* ({
	repository,
	project,
}: writeRepositoryVersionFx.Props) {
	const fileSystem = yield* FileSystem.FileSystem;
	const path = yield* Path.Path;
	const packageSource = yield* fileSystem.readFileString(
		path.resolve(repository, "package.json"),
	);
	const lockSource = yield* fileSystem.readFileString(
		path.resolve(repository, "package-lock.json"),
	);
	const packageManifest = yield* Effect.try(() =>
		PackageVersionSchema.parse(JSON.parse(packageSource)),
	);
	const packageLock = yield* Effect.try(() =>
		PackageLockVersionSchema.parse(JSON.parse(lockSource)),
	);
	if (
		packageLock.version !== packageManifest.version ||
		packageLock.packages[""].version !== packageManifest.version
	) {
		return yield* Effect.fail(
			new Error("package-lock.json does not match package.json after versioning."),
		);
	}
	if (project === undefined) return;
	const target = path.resolve(repository, project);
	const source = yield* fileSystem.readFileString(target);
	// Version maintenance preserves authored fields; project admission owns their validation.
	const manifest = yield* Effect.try(() =>
		z.record(z.string(), z.unknown()).parse(JSON.parse(source)),
	);
	const pending = `${target}.version.pending`;
	yield* Effect.gen(function* () {
		yield* fileSystem.writeFileString(
			pending,
			`${JSON.stringify(
				{
					...manifest,
					serakki: packageManifest.version,
				},
				undefined,
				"\t",
			)}\n`,
		);
		yield* fileSystem.rename(pending, target);
	}).pipe(
		Effect.ensuring(
			fileSystem
				.remove(pending, {
					force: true,
				})
				.pipe(Effect.orDie),
		),
	);
});
