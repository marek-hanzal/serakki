import { Effect, FileSystem, Path } from "effect";
import { SerakkiAppVersion } from "~shared/SerakkiAppMetadata";
import type { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { readGameResourceUsagesFn } from "~/game-config-resource/fn/readGameResourceUsagesFn";
import { GameProjectJsonSchema } from "~/game-config-source/schema/GameProjectJsonSchema";
import { encodeGameProjectFileStemFn } from "~/game-config-source/fn/encodeGameProjectFileStemFn";
import { parseVersionFn } from "~/game-version/fn/parseVersionFn";

/** Opaque media placeholders exercise directory admission without invoking native codecs. */
export const writeTestGameDirectoryFx = Effect.fn("writeTestGameDirectoryFx")(function* (
	root: string,
	config: GameConfigSchema.Type,
	packageId = config.meta.id,
	version = "1.0",
	serakki = SerakkiAppVersion,
) {
	const fileSystem = yield* FileSystem.FileSystem;
	const path = yield* Path.Path;
	const { items, ...game } = config;
	yield* fileSystem.makeDirectory(path.join(root, "items"), {
		recursive: true,
	});
	for (const [relative, body] of [
		[
			"project.json",
			{
				serakki,
				revision: 0,
			},
		],
		[
			"schema.json",
			GameProjectJsonSchema,
		],
		[
			"game.json",
			{
				$schema: "./schema.json",
				version: parseVersionFn(version),
				...game,
				meta: {
					...game.meta,
					id: packageId,
				},
			},
		],
	] as const)
		yield* fileSystem.writeFileString(path.join(root, relative), JSON.stringify(body));
	for (const item of Object.values(items))
		yield* fileSystem.writeFileString(
			path.join(root, "items", `${encodeGameProjectFileStemFn(item.uid)}.json`),
			JSON.stringify({
				$schema: "../schema.json",
				item,
			}),
		);
	const usages = readGameResourceUsagesFn(prepareGameConfigFn(config));
	for (const { resourceUid: uid, resourceType: type } of usages) {
		const resourceRoot = path.join(root, type);
		yield* fileSystem.makeDirectory(resourceRoot, {
			recursive: true,
		});
		yield* fileSystem.writeFileString(
			path.join(
				resourceRoot,
				`${uid}.${type === "music" || type === "sfx" ? "ogg" : "avif"}`,
			),
			"opaque media",
		);
		yield* fileSystem.writeFileString(
			path.join(resourceRoot, `${uid}.json`),
			JSON.stringify({
				title: uid,
			}),
		);
	}
	return root;
});
