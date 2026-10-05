import type { prepareCachedVisualResourceFx } from "~/game-config-resource/fx/prepareCachedVisualResourceFx";
import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";
import { open } from "node:fs/promises";
import { FileSystem, Path } from "effect";
import { Effect } from "effect";

import { compileGameDirectoryFx } from "~/game-config-compiler/fx/compileGameDirectoryFx";
import { readSerapackArtifactNameFn } from "~/serapack-artifact/fn/readSerapackArtifactNameFn";
import { assertGameConfigValidFx } from "~/game-config-compiler/fx/assertGameConfigValidFx";
import { Magic } from "~/serapack-artifact/constant/Magic";
import { prepareSerapackPayloadFx } from "./prepareSerapackPayloadFx";

export namespace packDirectoryFx {
	export interface Props {
		readonly input: string;
		readonly skipValidation?: boolean;
		readonly visualCache?: prepareCachedVisualResourceFx.Cache;
	}
}

const writeSerapackFx = Effect.fn("packDirectoryFx.writeSerapackFx")(
	(
		target: string,
		manifest: Buffer,
		config: Buffer,
		resources: prepareSerapackPayloadFx.Resource[],
	) =>
		Effect.tryPromise({
			try: async () => {
				const manifestLength = manifest.byteLength;
				const configLength = config.byteLength;
				const payloadLength =
					4 +
					manifestLength +
					configLength +
					resources.reduce((total, resource) => total + resource.length, 0);
				const file = await open(target, "wx");
				const contentHash = createHash("sha256");
				const writeFn = async (bytes: Uint8Array, payload: boolean) => {
					let offset = 0;
					while (offset < bytes.byteLength) {
						const { bytesWritten } = await file.write(
							bytes,
							offset,
							bytes.byteLength - offset,
							null,
						);
						if (bytesWritten === 0) throw new Error("Serapack write made no progress.");
						offset += bytesWritten;
					}
					if (payload) contentHash.update(bytes);
				};
				const streamPayloadFileFn = async (source: string) => {
					for await (const chunk of createReadStream(source)) {
						if (!Buffer.isBuffer(chunk))
							throw new TypeError("Serapack source stream yielded non-binary data.");
						await writeFn(chunk, true);
					}
				};
				try {
					const envelopeHeader = new Uint8Array(Magic.byteLength + 4);
					envelopeHeader.set(Magic);
					new DataView(envelopeHeader.buffer).setUint32(
						Magic.byteLength,
						payloadLength,
						true,
					);
					await writeFn(envelopeHeader, false);
					const payloadHeader = new Uint8Array(4);
					new DataView(payloadHeader.buffer).setUint32(0, manifestLength, true);
					await writeFn(payloadHeader, true);
					await writeFn(manifest, true);
					await writeFn(config, true);
					for (const resource of resources) {
						if (typeof resource.source === "string")
							await streamPayloadFileFn(resource.source);
						else await writeFn(resource.source, true);
					}
				} finally {
					await file.close();
				}
				return {
					bytes: Magic.byteLength + 4 + payloadLength,
					contentHash: contentHash.digest("hex"),
				};
			},
			catch: (cause) => cause,
		}),
);

/** Clears output and builds directly from immutable project sources, without a project lock. */
export const packDirectoryFx = Effect.fn("packDirectoryFx")(function* ({
	input,
	skipValidation = false,
	visualCache,
}: packDirectoryFx.Props) {
	const fileSystem = yield* FileSystem.FileSystem;
	const path = yield* Path.Path;
	const root = yield* fileSystem.realPath(path.resolve(input));
	const build = path.join(root, "build");
	yield* fileSystem.remove(build, {
		recursive: true,
		force: true,
	});
	yield* fileSystem.makeDirectory(build);
	const compilation = yield* compileGameDirectoryFx({
		input: root,
		skipValidation,
	});
	const config = yield* assertGameConfigValidFx(compilation);
	const identity = compilation.projectIdentity!;
	const filename = readSerapackArtifactNameFn(identity.packageId);
	const prepared = yield* prepareSerapackPayloadFx({
		input: root,
		config,
		resources: compilation.resources,
		version: identity.version,
		visualCache,
	});
	const artifact = yield* writeSerapackFx(
		path.join(build, filename),
		prepared.manifest,
		prepared.config,
		prepared.resources,
	)
		// A reported failure/interruption must wait for the native writer to close.
		.pipe(Effect.uninterruptible);
	return {
		input: root,
		build,
		serapack: path.join(build, filename),
		filename,
		packageId: identity.packageId,
		projectRevision: prepared.projectRevision,
		version: identity.version,
		json: compilation.json,
		resources: prepared.resources.length,
		bytes: artifact.bytes,
		contentHash: artifact.contentHash,
		diagnostics: compilation.diagnostics,
	} as const;
});
