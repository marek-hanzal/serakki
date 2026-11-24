import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { extname, join } from "node:path";
import { Effect } from "effect";
import { match } from "ts-pattern";

import type { OwnedStudioProjectRepository } from "~studio/project-authoring/type/OwnedStudioProjectRepository";
import { importStudioSelectedResourceFilesFx } from "~studio/resource-authoring/fx/importStudioSelectedResourceFilesFx";

export namespace importStudioRemoteArtworkFx {
	export interface Props {
		readonly file: {
			readonly mime_type?: string;
			readonly file_name?: string;
		};
		readonly bytes: Buffer;
		readonly revision: number;
		readonly projectId: string;
		readonly isProjectCurrentFn: () => boolean;
		readonly repository: OwnedStudioProjectRepository;
	}
}

/** Stages downloaded remote bytes as one file for the Studio's canonical Artwork import. */
export const importStudioRemoteArtworkFx = Effect.fn("importStudioRemoteArtworkFx")(
	({
		file,
		bytes,
		revision,
		projectId,
		isProjectCurrentFn,
		repository,
	}: importStudioRemoteArtworkFx.Props) =>
		Effect.gen(function* () {
			const name =
				file.file_name ??
				`Imported artwork.${match(file.mime_type)
					.with("image/avif", () => "avif")
					.with("image/webp", () => "webp")
					.otherwise(() => "png")}`;

			return yield* Effect.acquireUseRelease(
				Effect.tryPromise({
					try: () => mkdtemp(join(tmpdir(), "serakki-mcp-artwork-")),
					catch: (cause) =>
						new Error("Artwork import could not create temporary storage.", {
							cause,
						}),
				}),
				(temporaryRoot) =>
					Effect.gen(function* () {
						const path = join(temporaryRoot, `upload${extname(name)}`);
						yield* Effect.tryPromise({
							try: () => writeFile(path, bytes),
							catch: (cause) =>
								new Error("Artwork import could not stage the visual file.", {
									cause,
								}),
						}).pipe(Effect.uninterruptible);
						const imported = yield* importStudioSelectedResourceFilesFx({
							expectedRevision: revision,
							admitWriteFn: isProjectCurrentFn,
							files: [
								{
									name,
									path,
								},
							],
							projectId,
							repository,
							type: "artwork",
						});
						return {
							resource: imported.resources[0]!,
						};
					}),
				(temporaryRoot) =>
					Effect.tryPromise({
						try: () =>
							rm(temporaryRoot, {
								recursive: true,
								force: true,
							}),
						catch: (cause) => cause,
					}).pipe(Effect.ignore),
			);
		}),
);
