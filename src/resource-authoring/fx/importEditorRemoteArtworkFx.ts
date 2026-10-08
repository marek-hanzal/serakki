import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { extname, join } from "node:path";
import { Effect } from "effect";
import { match } from "ts-pattern";

import type { OwnedEditorProjectRepository } from "~/project-authoring/service/EditorProjectServiceOwnership";
import { downloadEditorArtworkFileFx } from "~/resource-authoring/fx/downloadEditorArtworkFileFx";
import { importEditorSelectedResourceFilesFx } from "~/resource-authoring/fx/importEditorSelectedResourceFilesFx";

export namespace importEditorRemoteArtworkFx {
	export interface Props {
		readonly input: {
			readonly file: {
				readonly download_url: string;
				readonly file_id: string;
				readonly mime_type?: string;
				readonly file_name?: string;
			};
			readonly revision: number;
		};
		readonly projectId: string;
		readonly isProjectCurrentFn?: () => boolean;
		readonly repository: OwnedEditorProjectRepository;
		readonly downloadBytesFx?: (url: string) => Effect.Effect<Buffer, unknown, never>;
	}
}

/** Bridges ChatGPT's temporary file URL into the Editor's canonical Artwork import. */
export const importEditorRemoteArtworkFx = Effect.fn("importEditorRemoteArtworkFx")(
	({
		input,
		projectId,
		isProjectCurrentFn,
		repository,
		downloadBytesFx = downloadEditorArtworkFileFx,
	}: importEditorRemoteArtworkFx.Props) =>
		Effect.gen(function* () {
			const project = yield* repository.readProjectFx(projectId);
			if (project === null)
				return yield* Effect.fail(new Error("The open Editor project is unavailable."));
			if (project.revision !== input.revision)
				return yield* Effect.fail(
					new Error(
						`Project revision changed; read the project again (current: ${project.revision}).`,
					),
				);

			const name =
				input.file.file_name ??
				`Imported artwork.${match(input.file.mime_type)
					.with("image/avif", () => "avif")
					.with("image/webp", () => "webp")
					.otherwise(() => "png")}`;

			const bytes = yield* downloadBytesFx(input.file.download_url);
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
						const imported = yield* importEditorSelectedResourceFilesFx({
							expectedRevision: input.revision,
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
							project: imported.project,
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
