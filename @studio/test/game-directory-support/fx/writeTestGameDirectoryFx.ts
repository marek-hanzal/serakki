import { createHash } from "node:crypto";
import { Effect, FileSystem, Path } from "effect";
import { SerakkiAppVersion } from "~/application-version/constant/SerakkiAppVersion";
import type { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { compileGameConfigFn } from "~/game-config/fn/compileGameConfigFn";
import { readGameResourceUsagesFn } from "~studio/game-config-resource/fn/readGameResourceUsagesFn";
import { readGameResourcePathFn } from "~/game-config-resource/fn/readGameResourcePathFn";

/** A synthetic compiled artifact; no Studio files are needed for Game admission. */
export const writeTestGameDirectoryFx = Effect.fn("writeTestGameDirectoryFx")(function* (
	root: string,
	config: GameConfigSchema.Type,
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
	const usages = readGameResourceUsagesFn(prepareGameConfigFn(compiled, "compiled"));
	const resources = new Map(
		usages.map(({ resourceUid: uid, resourceType: type }) => [
			uid,
			{
				uid,
				type,
				title: String(uid),
				size: Buffer.byteLength(body),
				version: createHash("sha256").update(body).digest("hex"),
			},
		]),
	);
	for (const resource of resources.values())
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
			resources: [
				...resources.values(),
			],
		}),
	);
	return root;
});
