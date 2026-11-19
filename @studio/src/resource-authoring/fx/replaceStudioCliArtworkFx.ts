import { stat } from "node:fs/promises";
import { isAbsolute } from "node:path";
import { Effect } from "effect";
import { ProjectRepositoryError } from "~studio/project-authoring/error/ProjectRepositoryError";
import type { OwnedStudioProjectRepository } from "~studio/project-authoring/type/OwnedStudioProjectRepository";
import type { StudioCliReplaceArtworkSchema } from "~studio/resource-authoring/schema/StudioCliReplaceArtworkSchema";

export const replaceStudioCliArtworkFx = Effect.fn("replaceStudioCliArtworkFx")(function* ({
	input,
	repository,
	readProjectIdFn,
}: {
	readonly input: StudioCliReplaceArtworkSchema.Type;
	readonly repository: OwnedStudioProjectRepository;
	readonly readProjectIdFn: () => string | undefined;
}) {
	const { projectId, artworkId, token, path } = input;
	const receipt = yield* repository.writeProjectSnapshotFx({
		token,
		readProjectIdFn: () => (readProjectIdFn() === projectId ? projectId : undefined),
		writeFx: (project) =>
			Effect.gen(function* () {
				const artwork = project.resources.find(({ uid }) => uid === artworkId);
				if (artwork?.type !== "artwork")
					return yield* Effect.fail(
						new ProjectRepositoryError({
							operation: "replace-resource",
							message: `Artwork ${JSON.stringify(artworkId)} does not exist.`,
						}),
					);
				if (!isAbsolute(path))
					return yield* Effect.fail(
						new ProjectRepositoryError({
							operation: "replace-resource",
							message: "Select an absolute path to an Artwork file.",
						}),
					);
				const file = yield* Effect.tryPromise({
					try: () => stat(path),
					catch: (cause) =>
						new ProjectRepositoryError({
							operation: "replace-resource",
							message: "The Artwork source file could not be read.",
							cause,
						}),
				});
				if (!file.isFile())
					return yield* Effect.fail(
						new ProjectRepositoryError({
							operation: "replace-resource",
							message: "The Artwork source must be a regular file.",
						}),
					);
				yield* repository.replaceResourceFx({
					projectId,
					expectedRevision: project.revision,
					resourceUid: artworkId,
					admitWriteFn: () => readProjectIdFn() === projectId,
					resource: {
						uid: artworkId,
						type: "artwork",
						title: artwork.title,
						path,
						size: file.size,
					},
				});
			}),
	});
	return {
		artworkId,
		token: receipt.token,
	};
});
