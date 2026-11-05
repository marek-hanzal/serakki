import { readResourceExtensionFn } from "~/game-config-resource/fn/readResourceExtensionFn";
import { match } from "ts-pattern";
import { Effect, Path } from "effect";

import { GameProjectManifestFileName } from "~/game-config-source/constant/GameProjectManifestFileName";
import type { ProjectPaths } from "~/project-authoring/type/ProjectPaths";
import type { ResourceTypeSchema } from "~/game-config-resource/schema/ResourceTypeSchema";

/** Resolves every fixed and identity-derived path below one Studio project root. */
export const createProjectPathsFx = Effect.fn("createProjectPathsFx")(function* (
	projectRoot: string,
) {
	const path = yield* Path.Path;
	const root = path.resolve(projectRoot);
	const artwork = path.join(root, "artwork");
	const image = path.join(root, "image");
	const music = path.join(root, "music");
	const sfx = path.join(root, "sfx");

	const readResourceFileFx = Effect.fn("ProjectPaths.readResourceFileFx")(function* (
		directory: string,
		resourceUid: string,
		extension: ".ogg" | ".avif" | ".pack.avif" | ".f16",
	) {
		// biome-ignore-start lint/plugin/review-long-condition: These filename forms must all be rejected before joining a resource UID to the project path.
		if (
			path.basename(resourceUid) !== resourceUid ||
			resourceUid.includes("\\") ||
			resourceUid.includes("\0") ||
			resourceUid === "." ||
			resourceUid === ".."
		) {
			return yield* Effect.fail(
				new Error(
					`Resource ${JSON.stringify(resourceUid)} cannot be represented by a source filename.`,
				),
			);
		}
		// biome-ignore-end lint/plugin/review-long-condition: Filename admission ends here.
		return path.join(directory, `${resourceUid}${extension}`);
	});
	const resourceFileFx = ({
		uid,
		type,
	}: {
		readonly uid: string;
		readonly type: ResourceTypeSchema.Type;
	}) =>
		match(type)
			.with("artwork", () => readResourceFileFx(artwork, uid, ".avif"))
			.with("image", () => readResourceFileFx(image, uid, ".avif"))
			.with("music", () => readResourceFileFx(music, uid, ".ogg"))
			.with("sfx", () => readResourceFileFx(sfx, uid, ".ogg"))
			.with("material", () =>
				readResourceFileFx(
					path.join(root, "material"),
					uid,
					readResourceExtensionFn("material", uid) === "f16" ? ".f16" : ".avif",
				),
			)
			.exhaustive();

	return {
		root,
		build: path.join(root, "build"),
		gitignoreFile: path.join(root, ".gitignore"),
		projectFile: path.join(root, GameProjectManifestFileName),
		lockFile: path.join(root, "studio.lock"),
		artworkFileFx: (resourceUid) => readResourceFileFx(artwork, resourceUid, ".avif"),
		resourcePackFileFx: ({ uid, type }) =>
			readResourceFileFx(type === "artwork" ? artwork : image, uid, ".pack.avif"),
		resourceFileFx,
	} satisfies ProjectPaths;
});
