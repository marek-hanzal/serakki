import { match } from "ts-pattern";
import { Effect, Path } from "effect";

import { GameProjectManifestFileName } from "~studio/game-config-source/constant/GameProjectManifestFileName";
import type { ProjectPaths } from "~studio/project-authoring/type/ProjectPaths";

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
		resourceUid: number,
		extension: ".ogg" | ".avif" | ".pack.avif" | ".bin",
	) {
		return path.join(directory, `${resourceUid}${extension}`);
	});
	const resourceFileFx = ({ uid, type }: ProjectPaths.ResourceFileProps) =>
		match(type)
			.with("artwork", () => readResourceFileFx(artwork, uid, ".avif"))
			.with("image", () => readResourceFileFx(image, uid, ".avif"))
			.with("music", () => readResourceFileFx(music, uid, ".ogg"))
			.with("sfx", () => readResourceFileFx(sfx, uid, ".ogg"))
			.with("material", () => readResourceFileFx(path.join(root, "material"), uid, ".bin"))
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
