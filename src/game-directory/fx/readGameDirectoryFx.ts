import { createHash } from "node:crypto";
import { Effect, FileSystem, Path } from "effect";
import { GamePackSchema } from "~/game-pack/schema/GamePackSchema";
import { admitGamePackFx } from "~/game-pack/fx/admitGamePackFx";
import { readGameResourcePathFn } from "~/game-config-resource/fn/readGameResourcePathFn";
import type { GameDirectory } from "../type/GameDirectory";

/** Game accepts only a compiled pack; Studio sources never provide a fallback. */
export const readGameDirectoryFx = Effect.fn("readGameDirectoryFx")(function* ({
	input,
}: {
	readonly input: string;
}) {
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
	yield* admitGamePackFx(pack);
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
	} satisfies GameDirectory;
});
