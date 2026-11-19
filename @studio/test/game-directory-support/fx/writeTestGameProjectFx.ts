import { Effect, FileSystem, Path } from "effect";
import { SerakkiAppVersion } from "~/application-version/constant/SerakkiAppVersion";
import type { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { readGameResourceUsagesFn } from "~/game-config-resource/fn/readGameResourceUsagesFn";
import { readResourceExtensionFn } from "~/game-config-resource/fn/readResourceExtensionFn";

/** Opaque media placeholders exercise source compilation without invoking native codecs. */
export const writeTestGameProjectFx = Effect.fn("writeTestGameProjectFx")(function* (
	root: string,
	config: GameConfigSchema.Type,
	packageId = config.meta.id,
	version = "1.0",
	serakki = SerakkiAppVersion,
) {
	const fileSystem = yield* FileSystem.FileSystem;
	const path = yield* Path.Path;
	const usages = readGameResourceUsagesFn(prepareGameConfigFn(config));
	const resources = Array.from(
		new Map(
			usages.map(({ resourceUid: uid, resourceType: type }) => [
				uid,
				{
					uid,
					type,
					title: String(uid),
				},
			]),
		).values(),
	);
	yield* fileSystem.makeDirectory(root, {
		recursive: true,
	});
	yield* fileSystem.writeFileString(
		path.join(root, "project.json"),
		JSON.stringify({
			serakki,
			revision: 0,
			version: {
				major: Number(version.slice(0, version.indexOf("."))),
				minor: Number(version.slice(version.indexOf(".") + 1).split("-")[0]),
				...(version.includes("-")
					? {
							suffix: version.slice(version.indexOf("-") + 1),
						}
					: {}),
			},
			config: {
				...config,
				meta: {
					...config.meta,
					id: packageId,
				},
			},
			resources,
			notes: {},
		}),
	);
	for (const { uid, type } of resources) {
		const resourceRoot = path.join(root, type);
		yield* fileSystem.makeDirectory(resourceRoot, {
			recursive: true,
		});
		yield* fileSystem.writeFileString(
			path.join(resourceRoot, `${uid}.${readResourceExtensionFn(type)}`),
			"opaque media",
		);
		if (type === "artwork" || type === "image")
			yield* fileSystem.writeFileString(
				path.join(resourceRoot, `${uid}.pack.avif`),
				"opaque media",
			);
	}
	return root;
});
