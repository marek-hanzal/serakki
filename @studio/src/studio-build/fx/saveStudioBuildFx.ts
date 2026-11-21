import { sha256 } from "@noble/hashes/sha2.js";
import { bytesToHex } from "@noble/hashes/utils.js";
import { Effect } from "effect";
import { readGameResourcePathFn } from "~/game-config-resource/fn/readGameResourcePathFn";
import { compileGameConfigFn } from "~/game-config/fn/compileGameConfigFn";
import { normalizeGameConfigFn } from "~/game-config/fn/normalizeGameConfigFn";
import { serializeGameConfigFn } from "~studio/game-config/fn/serializeGameConfigFn";
import { encodeGameProjectFileStemFn } from "~/game-directory/fn/encodeGameProjectFileStemFn";
import { GamePackSchema } from "~/game-pack/schema/GamePackSchema";
import { formatVersionFn } from "~studio/game-version/fn/formatVersionFn";
import { saveDirectoryFx } from "~studio/browser/fx/saveDirectoryFx";
import { optimizeGameConfigFn } from "~studio/game-config/fn/optimizeGameConfigFn";
import { ProjectRepository } from "~studio/project-authoring/service/ProjectRepository";
import { ProjectResourceUrls } from "~studio/project-resource/service/ProjectResourceUrls";
import type { StudioProjectBuildSchema } from "~studio/studio-build/schema/StudioProjectBuildSchema";

export namespace saveStudioBuildFx {
	export interface Props {
		readonly artifact: StudioProjectBuildSchema.Type;
		readonly directory: FileSystemDirectoryHandle;
		readonly signal: AbortSignal;
		readonly isCurrentFn: () => boolean;
		readonly onProgressFn: (progress: saveDirectoryFx.Progress) => void;
	}
}

/** Saves one prepared game in one media pass; final content hashes enter pack.json only after streaming. */
export const saveStudioBuildFx = Effect.fn("saveStudioBuildFx")(function* ({
	artifact,
	directory,
	signal,
	isCurrentFn,
	onProgressFn,
}: saveStudioBuildFx.Props) {
	const repository = yield* ProjectRepository;
	const urls = yield* ProjectResourceUrls;
	const assertCurrentFx = Effect.gen(function* () {
		yield* Effect.try({
			try: () => signal.throwIfAborted(),
			catch: (cause) => cause,
		});
		const current = yield* repository.readProjectFx(artifact.projectId);
		if (
			current === null ||
			!isCurrentFn() ||
			current.revision !== artifact.revision ||
			formatVersionFn(current.version) !== artifact.version
		)
			return yield* Effect.fail(new Error("The project changed. Build again before saving."));
		const { $schema: _schema, ...config } = optimizeGameConfigFn(
			serializeGameConfigFn(current.config),
		);
		if (
			JSON.stringify(normalizeGameConfigFn(compileGameConfigFn(config))) !==
			JSON.stringify(normalizeGameConfigFn(artifact.pack.config))
		)
			return yield* Effect.fail(new Error("The project changed. Build again before saving."));
		for (const selected of artifact.resources) {
			const resource = current.resources.find(({ uid }) => uid === selected.uid);
			const body =
				selected.type === "artwork" || selected.type === "image"
					? resource?.pack
					: resource;
			if (
				resource?.type !== selected.type ||
				body?.version !== selected.version ||
				body?.size !== selected.size
			)
				return yield* Effect.fail(
					new Error(`Build resource ${selected.uid} changed. Build again before saving.`),
				);
		}
	});
	return yield* saveDirectoryFx({
		directory,
		prefix: `${encodeGameProjectFileStemFn(artifact.projectId)}-game`,
		signal,
		onProgressFn,
		prepareFx: Effect.gen(function* () {
			yield* assertCurrentFx;

			const session = yield* urls.openSessionFx(artifact.projectId);
			const files = yield* Effect.try(() =>
				artifact.resources.map((resource) => ({
					path: readGameResourcePathFn(resource),
					size: resource.size,
					hash: resource.hash,
					url: session.readUrlFn({
						projectId: artifact.projectId,
						resourceUid: resource.uid,
						version: resource.version,
						...(resource.type === "artwork" || resource.type === "image"
							? {
									body: "pack" as const,
								}
							: {}),
					}),
				})),
			);
			return {
				files,

				manifest: {
					path: "pack.json",
					contentFn: (saved) => {
						const hashes = new Map(
							saved.map((file) => [
								file.path,
								file.hash,
							]),
						);
						const pack = GamePackSchema.parse({
							...artifact.pack,
							resources: artifact.resources.map(({ uid, type, title, size }) => ({
								uid,
								type,
								title,
								size,
								version: hashes.get(
									readGameResourcePathFn({
										uid,
										type,
									}),
								),
							})),
						});
						pack.config = normalizeGameConfigFn(pack.config);
						const bytes = new TextEncoder().encode(JSON.stringify(pack));
						if (bytesToHex(sha256(bytes)) !== artifact.contentHash)
							throw new Error("The saved game differs from the selected build.");
						return bytes;
					},
				},
				assertCurrentFx,
			};
		}),
	});
});
