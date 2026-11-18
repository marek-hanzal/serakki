import { Effect, FileSystem, Path } from "effect";
import { z } from "zod";

import { SerakkiVersionSchema } from "~/application-version/schema/SerakkiVersionSchema";

// These projections admit only the version fields this maintenance step owns.
const PackageVersionSchema = z.looseObject({
	version: SerakkiVersionSchema,
});
const PackageLockVersionSchema = z.looseObject({
	version: SerakkiVersionSchema.optional(),
	packages: z.looseObject({
		"": PackageVersionSchema,
	}),
});

export namespace stampRepositoryProjectsFx {
	export interface Props {
		readonly repository: string;
		readonly projects: readonly string[];
	}
}

/** Preflights the whole batch; release owns rollback if a later filesystem write fails. */
export const stampRepositoryProjectsFx = Effect.fn("stampRepositoryProjectsFx")(function* ({
	repository,
	projects,
}: stampRepositoryProjectsFx.Props) {
	const fileSystem = yield* FileSystem.FileSystem;
	const path = yield* Path.Path;
	const packageSource = yield* fileSystem.readFileString(
		path.resolve(repository, "@game/package.json"),
	);
	const lockSource = yield* fileSystem.readFileString(
		path.resolve(repository, "@game/package-lock.json"),
	);
	const packageManifest = yield* Effect.try(() =>
		PackageVersionSchema.parse(JSON.parse(packageSource)),
	);
	const packageLock = yield* Effect.try(() =>
		PackageLockVersionSchema.parse(JSON.parse(lockSource)),
	);
	if (
		(packageLock.version !== undefined && packageLock.version !== packageManifest.version) ||
		packageLock.packages[""].version !== packageManifest.version
	) {
		return yield* Effect.fail(
			new Error("package-lock.json does not match package.json after versioning."),
		);
	}
	const prepared = yield* Effect.forEach(projects, (project) =>
		Effect.gen(function* () {
			const target = path.resolve(repository, project);
			const source = yield* fileSystem.readFileString(target);
			// Stamping preserves authored fields; project admission owns their validation.
			const manifest = yield* Effect.try(() =>
				z.record(z.string(), z.unknown()).parse(JSON.parse(source)),
			);
			return {
				target,
				manifest,
			};
		}),
	);
	for (const { target, manifest } of prepared) {
		if (manifest.serakki === packageManifest.version) continue;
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
	}
});
