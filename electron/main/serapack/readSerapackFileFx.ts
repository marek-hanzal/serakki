import { VisualResourceLimits } from "~/game-config-resource/constant/VisualResourceLimits";
import { open } from "node:fs/promises";
import { createVisualThumbnailFx } from "~/game-config-resource/fx/createVisualThumbnailFx";
import { Effect, type FileSystem } from "effect";
import { basename } from "node:path";

import type { SerakkiElectronApi } from "~electron/contract/SerakkiElectronApi";
import { ElectronMainError } from "../ElectronMainError";
import { readSerapackFileConfigFx } from "~/serapack-artifact/fx/readSerapackFileConfigFx";
import { readSerapackFileLayoutFx } from "~/serapack-artifact/fx/readSerapackFileLayoutFx";
import { verifySerapackFileProvenanceFx } from "~/serapack-artifact/fx/verifySerapackFileProvenanceFx";
import type { SerapackProvenanceSchema } from "~/serapack-artifact/schema/SerapackProvenanceSchema";

export namespace readSerapackFileFx {
	export interface Props {
		readonly serapackPath: string;
		readonly fileSystem: FileSystem.FileSystem;
		readonly source: SerakkiElectronApi.SerapackFile["source"];
		readonly includeIcon?: boolean;
		readonly verifyProvenanceFx?: (props: {
			readonly serapackPath: string;
		}) => Effect.Effect<SerapackProvenanceSchema.Type, never, never>;
	}
}

/** Inspects package metadata and optionally reads its bounded authored icon. */
export const readSerapackFileFx = Effect.fn("readSerapackFileFx")(
	({
		serapackPath,
		fileSystem,
		source,
		verifyProvenanceFx,
		includeIcon = false,
	}: readSerapackFileFx.Props) =>
		Effect.gen(function* () {
			if (!(yield* fileSystem.exists(serapackPath))) return null;
			const layout = yield* readSerapackFileLayoutFx(serapackPath);
			const config = yield* readSerapackFileConfigFx(layout);
			const provenance =
				verifyProvenanceFx === undefined
					? yield* verifySerapackFileProvenanceFx(layout)
					: yield* verifyProvenanceFx({
							serapackPath,
						});
			const icon = layout.resources.find(
				(resource) =>
					includeIcon &&
					resource.uid === config.resources.icon &&
					resource.type === "artwork" &&
					resource.length <= VisualResourceLimits.maxBytes,
			);
			const iconUrl =
				icon === undefined
					? undefined
					: yield* Effect.tryPromise({
							try: async () => {
								const file = await open(serapackPath, "r");
								try {
									const bytes = Buffer.alloc(icon.length);
									const { bytesRead } = await file.read(
										bytes,
										0,
										icon.length,
										icon.offset,
									);
									if (bytesRead !== icon.length)
										throw new Error("Truncated Serapack icon.");
									return bytes;
								} finally {
									await file.close();
								}
							},
							catch: (cause) => cause,
						}).pipe(
							Effect.flatMap(createVisualThumbnailFx),
							Effect.catch(() => Effect.succeed(undefined)),
						);
			return {
				...(iconUrl === undefined
					? {}
					: {
							iconUrl,
						}),
				packageId: config.meta.id,
				filename: basename(serapackPath),
				contentHash: layout.contentHash,
				title: config.meta.title,
				runtime: config.meta.runtime,
				version: layout.manifest.version,
				serakki: layout.manifest.serakki,
				projectRevision: layout.manifest.projectRevision,
				provenance,
				source,
				overridesBundled: false,
				isDefault: source === "bundled" && basename(serapackPath) === "game.serapack",
			} satisfies SerakkiElectronApi.SerapackFile;
		}).pipe(
			Effect.mapError(
				(cause) =>
					new ElectronMainError({
						operation: `read ${source} Serapack`,
						cause,
					}),
			),
		),
);
