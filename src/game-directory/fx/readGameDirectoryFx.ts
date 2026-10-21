import { createHash } from "node:crypto";
import { Effect, FileSystem, Path } from "effect";
import type { GameRuntimeEnumSchema } from "~/game-config/schema/GameRuntimeEnumSchema";
import { GamePackSchema } from "~/game-pack/schema/GamePackSchema";
import { admitGamePackFx } from "~/game-pack/fx/admitGamePackFx";
import { readGameResourcePathFn } from "~/game-config-resource/fn/readGameResourcePathFn";
import type { GameDirectory } from "../type/GameDirectory";
import { admitGameRuntimeFx } from "./admitGameRuntimeFx";

export namespace readGameDirectoryFx {
	export interface Props {
		readonly input: string;
		readonly expectedPackageId?: string;
		readonly runtime?: GameRuntimeEnumSchema.Type;
	}
}

/** Game accepts only a compiled pack; Studio sources never provide a fallback. */
export const readGameDirectoryFx = Effect.fn("readGameDirectoryFx")(function* ({
	input,
	expectedPackageId,
	runtime,
}: readGameDirectoryFx.Props) {
	const fileSystem = yield* FileSystem.FileSystem;
	const path = yield* Path.Path;
	const root = yield* fileSystem.realPath(path.resolve(input));
	const source = yield* fileSystem.readFile(path.join(root, "pack.json"));
	const pack = yield* Effect.try({
		try: () =>
			GamePackSchema.parse(
				JSON.parse(
					new TextDecoder("utf-8", {
						fatal: true,
					}).decode(source),
				),
			),
		catch: (cause) =>
			cause instanceof Error
				? cause
				: new Error("Invalid compiled game pack.", {
						cause,
					}),
	});
	const diagnostics = yield* admitGamePackFx(pack);
	if (runtime !== undefined) yield* admitGameRuntimeFx(runtime, pack.config.meta.runtime);
	if (expectedPackageId !== undefined && expectedPackageId !== pack.projectId)
		return yield* Effect.fail(
			new Error(
				`Game was addressed as package ${expectedPackageId}, but its pack declares ${pack.projectId}.`,
			),
		);
	return {
		root,
		config: pack.config,
		packageId: pack.projectId,
		version: pack.version,
		serakki: pack.serakki,
		projectRevision: pack.projectRevision,
		contentHash: createHash("sha256").update(source).digest("hex"),
		resources: pack.resources.map((resource) => ({
			uid: resource.uid,
			type: resource.type,
			path: path.join(root, readGameResourcePathFn(resource)),
			size: resource.size,
			version: resource.version,
			metadata: {
				title: resource.title,
			},
		})),
		json: 1,
		diagnostics,
	} satisfies GameDirectory;
});
