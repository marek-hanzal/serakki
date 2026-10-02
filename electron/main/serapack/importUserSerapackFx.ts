import { randomUUID } from "node:crypto";
import { basename, join } from "node:path";
import { Effect, type FileSystem } from "effect";

import type { SerakkiElectronApi } from "~electron/contract/SerakkiElectronApi";
import { extractSerapackFileFx } from "~/serapack-admission/fx/extractSerapackFileFx";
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

/** Stream-validates and copies one selected Serapack into the user catalog. */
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
	const extractionRoot = join(importRoot, "extracted");
	return yield* Effect.gen(function* () {
		yield* fileSystem.makeDirectory(importRoot, {
			recursive: true,
		});
		yield* fileSystem.copyFile(sourcePath, stagedSource);
		const extracted = yield* extractSerapackFileFx({
			serapackPath: stagedSource,
			outputRoot: extractionRoot,
			runtime,
		});
		const existing = yield* resolveSerapackFileFx({
			root: userRoot,
			packageId: extracted.packageId,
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
					if (current !== null && current.packageId !== extracted.packageId) {
						return yield* Effect.fail(
							new Error("The import target now belongs to a different Serapack."),
						);
					}
					yield* fileSystem.copyFile(stagedSource, lockedTarget);
				}),
		);
		return {
			packageId: extracted.packageId,
			filename: basename(target),
			contentHash: extracted.contentHash,
			title: extracted.config.meta.title,
			runtime: extracted.config.meta.runtime,
			version: extracted.version,
			serakki: extracted.serakki,
			projectRevision: extracted.projectRevision,
			provenance: extracted.provenance,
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
