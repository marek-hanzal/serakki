import { createHash } from "node:crypto";
import { Effect, FileSystem, Path } from "effect";
import { SerakkiAppVersion } from "~/application-version/constant/SerakkiAppVersion";
import type { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { compileGameConfigFn } from "~/game-config/fn/compileGameConfigFn";
import { readGameResourcePathFn } from "~/game-config-resource/fn/readGameResourcePathFn";
import type { ResourceDescriptor } from "~/game-config-resource/type/ResourceDescriptor";

/** A synthetic compiled artifact; the caller lists the media its config references, as Studio Build packs them. */
export const writeTestGameDirectoryFx = Effect.fn("writeTestGameDirectoryFx")(function* (
	root: string,
	config: GameConfigSchema.Type,
	resources: readonly Pick<ResourceDescriptor, "uid" | "type">[],
	packageId = config.meta.id,
	version = "1.0",
	serakki = SerakkiAppVersion,
) {
	const fs = yield* FileSystem.FileSystem;
	const path = yield* Path.Path;
	yield* fs.makeDirectory(root, {
		recursive: true,
	});
	const body = "opaque media";
	const compiled = compileGameConfigFn(config);
	const packed = resources.map(({ uid, type }) => ({
		uid,
		type,
		title: String(uid),
		size: Buffer.byteLength(body),
		version: createHash("sha256").update(body).digest("hex"),
	}));
	for (const resource of packed)
		yield* fs.writeFileString(path.join(root, readGameResourcePathFn(resource)), body);
	yield* fs.writeFileString(
		path.join(root, "pack.json"),
		JSON.stringify({
			projectId: packageId,
			version,
			serakki,
			projectRevision: 0,
			config: {
				...compiled,
				meta: {
					...compiled.meta,
					id: packageId,
				},
			},
			resources: packed,
		}),
	);
	return root;
});
