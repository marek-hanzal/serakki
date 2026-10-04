import { createReadStream, createWriteStream } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { pipeline } from "node:stream/promises";
import { Effect } from "effect";
import type { GameRuntimeEnumSchema } from "~/game-config/schema/GameRuntimeEnumSchema";
import type { ExtractedSerapack } from "~/serapack-admission/type/ExtractedSerapack";
import { admitSerapackFileFx } from "./admitSerapackFileFx";

const copyRangeFx = Effect.fn("extractSerapackFileFx.copyRangeFx")(
	(source: string, offset: number, length: number, target: string) =>
		Effect.tryPromise({
			try: async () => {
				if (length === 0) {
					await writeFile(target, new Uint8Array());
					return;
				}
				await pipeline(
					createReadStream(source, {
						start: offset,
						end: offset + length - 1,
					}),
					createWriteStream(target, {
						flags: "wx",
					}),
				);
			},
			catch: (cause) => cause,
		}),
);

export namespace extractSerapackFileFx {
	export interface Props {
		readonly serapackPath: string;
		readonly expectedPackageId?: string;
		readonly outputRoot: string;
		readonly runtime?: GameRuntimeEnumSchema.Type;
	}
}

/** Admits one Serapack and copies raw resource ranges without decoding media. */
export const extractSerapackFileFx = Effect.fn("extractSerapackFileFx")(function* ({
	serapackPath,
	expectedPackageId,
	outputRoot,
	runtime,
}: extractSerapackFileFx.Props) {
	const { layout, config, provenance } = yield* admitSerapackFileFx({
		serapackPath,
		expectedPackageId,
		runtime,
	});
	const packageId = config.meta.id;
	const resourcesRoot = join(outputRoot, "resources");
	yield* Effect.tryPromise({
		try: () =>
			mkdir(resourcesRoot, {
				recursive: true,
			}),
		catch: (cause) => cause,
	});
	const resources = [];
	for (let index = 0; index < layout.resources.length; index += 1) {
		const resource = layout.resources[index];
		const path = join(resourcesRoot, String(index).padStart(6, "0"));
		yield* copyRangeFx(serapackPath, resource.offset, resource.length, path);
		resources.push({
			uid: resource.uid,
			type: resource.type,
			path,
			size: resource.length,
			metadata: resource.metadata,
		});
	}
	return {
		serakki: layout.manifest.serakki,
		config,
		contentHash: layout.contentHash,
		packageId,
		provenance,
		resources,
		version: layout.manifest.version,
		projectRevision: layout.manifest.projectRevision,
	} satisfies ExtractedSerapack;
});
