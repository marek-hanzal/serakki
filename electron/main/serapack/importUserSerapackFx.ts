import { randomUUID } from "node:crypto";
import { basename, dirname, join } from "node:path";
import { Effect, type FileSystem } from "effect";

import type { SerakkiElectronApi } from "~electron/contract/SerakkiElectronApi";
import { admitSerapackFileFx } from "~/serapack-admission/fx/admitSerapackFileFx";
import { withSerapackFileLockFx } from "./withSerapackFileLockFx";
import { resolveSerapackFileFx } from "./resolveSerapackFileFx";
import { readSerapackFileFx } from "./readSerapackFileFx";
import type { GameRuntimeEnumSchema } from "~/game-config/schema/GameRuntimeEnumSchema";

export namespace importUserSerapackFx {
	export interface Props {
		readonly fileSystem: FileSystem.FileSystem;
		readonly sourcePath: string;
		readonly stagingRoot: string;
		readonly userRoot: string;
		readonly runtime: GameRuntimeEnumSchema.Type;
	}
}

/** Admits and copies one selected archive without materializing its media resources. */
export const importUserSerapackFx = Effect.fn("importUserSerapackFx")(function* ({
	fileSystem,
	sourcePath,
	stagingRoot,
	userRoot,
	runtime,
}: importUserSerapackFx.Props) {
	yield* fileSystem.makeDirectory(stagingRoot, {
		recursive: true,
	});
	const importId = randomUUID();
	const importRoot = join(stagingRoot, `.import-${importId}`);
	const stagedSource = join(importRoot, "source.serapack");
	return yield* Effect.gen(function* () {
		// Native mkdir/copy callbacks must settle before the staging finalizer removes their paths.
		yield* fileSystem
			.makeDirectory(importRoot, {
				recursive: true,
			})
			.pipe(
				Effect.andThen(fileSystem.copyFile(sourcePath, stagedSource)),
				Effect.uninterruptible,
			);
		const { layout, config, provenance } = yield* admitSerapackFileFx({
			serapackPath: stagedSource,
			runtime,
		});
		const existing = yield* resolveSerapackFileFx({
			root: userRoot,
			packageId: config.meta.id,
			source: "user",
			fileSystem,
		});
		const target = join(userRoot, existing?.filename ?? `${importId}.serapack`);
		yield* fileSystem.makeDirectory(userRoot, {
			recursive: true,
		});
		yield* withSerapackFileLockFx(
			{
				serapackPath: target,
				fileSystem,
			},
			(lockedTarget) =>
				Effect.gen(function* () {
					const current = yield* readSerapackFileFx({
						serapackPath: lockedTarget,
						fileSystem,
						source: "user",
					});
					if (current !== null && current.packageId !== config.meta.id) {
						return yield* Effect.fail(
							new Error("The import target now belongs to a different Serapack."),
						);
					}
					const pending = join(dirname(lockedTarget), `.import-${importId}.pending`);
					// Keep the current archive intact until one same-filesystem rename publishes its replacement.
					// Once writing starts, join native I/O and cleanup before releasing the file lock.
					yield* fileSystem.copyFile(stagedSource, pending).pipe(
						Effect.andThen(fileSystem.rename(pending, lockedTarget)),
						Effect.uninterruptible,
						Effect.ensuring(
							fileSystem
								.remove(pending, {
									force: true,
								})
								.pipe(Effect.ignore),
						),
					);
				}),
		);
		return {
			packageId: config.meta.id,
			filename: basename(target),
			contentHash: layout.contentHash,
			title: config.meta.title,
			runtime: config.meta.runtime,
			version: layout.manifest.version,
			serakki: layout.manifest.serakki,
			projectRevision: layout.manifest.projectRevision,
			provenance,
			source: "user",
			overridesBundled: false,
			isDefault: false,
		} satisfies SerakkiElectronApi.SerapackFile;
	}).pipe(
		Effect.ensuring(
			fileSystem
				.remove(importRoot, {
					force: true,
					recursive: true,
				})
				.pipe(Effect.ignore),
		),
	);
});
