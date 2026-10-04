import type { writeCachedVisualResourceFx } from "~/game-config-resource/fx/writeCachedVisualResourceFx";
import { createHash, randomUUID } from "node:crypto";
import { createReadStream } from "node:fs";
import { open, stat } from "node:fs/promises";
import { FileSystem, Path } from "effect";
import { Effect } from "effect";

import { compileGameDirectoryFx } from "~/game-config-compiler/fx/compileGameDirectoryFx";
import { readSerapackArtifactNameFn } from "~/serapack-artifact/fn/readSerapackArtifactNameFn";
import { createFilesystemWriteFx } from "~/filesystem-write/fx/createFilesystemWriteFx";
import { assertGameConfigValidFx } from "~/game-config-compiler/fx/assertGameConfigValidFx";
import { SerapackLimits } from "~shared/SerapackLimits";
import { Magic } from "~/serapack-artifact/constant/Magic";
import { stageSerapackResourcesFx } from "./stageSerapackResourcesFx";
import { prepareSerapackPayloadFx } from "./prepareSerapackPayloadFx";

export namespace packDirectoryFx {
	export interface Props {
		readonly input: string;
		readonly skipValidation?: boolean;
		readonly visualCache?: writeCachedVisualResourceFx.Cache;
	}
}

const writeSerapackFx = Effect.fn("packDirectoryFx.writeSerapackFx")(
	(
		target: string,
		manifestPath: string,
		configPath: string,
		resources: stageSerapackResourcesFx.File[],
	) =>
		Effect.tryPromise({
			try: async () => {
				const manifestLength = Number((await stat(manifestPath)).size);
				const configLength = Number((await stat(configPath)).size);
				const payloadLength =
					4 +
					manifestLength +
					configLength +
					resources.reduce((total, resource) => total + resource.length, 0);
				if (payloadLength < 1 || payloadLength > SerapackLimits.maxPayloadBytes)
					throw new Error(`Invalid Serapack payload length ${payloadLength}.`);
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
				const copyPayloadFileFn = async (source: string) => {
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
					await copyPayloadFileFn(manifestPath);
					await copyPayloadFileFn(configPath);
					for (const resource of resources) await copyPayloadFileFn(resource.path);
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

/** Compiles, validates, and publishes one canonical project build directory. */
const packDirectoryUnlockedFx = Effect.fn("packDirectoryFx.unlocked")(function* ({
	input,
	skipValidation = false,
	visualCache,
}: packDirectoryFx.Props) {
	const fileSystem = yield* FileSystem.FileSystem;
	const path = yield* Path.Path;
	const compilation = yield* compileGameDirectoryFx({
		input,
		skipValidation,
	});
	const config = yield* assertGameConfigValidFx(compilation);
	const identity = compilation.projectIdentity!;
	const root = yield* fileSystem.realPath(path.resolve(input));
	const build = path.join(root, "build");
	const temporary = path.join(root, `.serapack-build.${randomUUID()}`);
	const filename = readSerapackArtifactNameFn(identity.packageId);
	const artifact = yield* Effect.gen(function* () {
		const prepared = yield* prepareSerapackPayloadFx({
			input: root,
			temporary,
			config,
			resources: compilation.resources,
			version: identity.version,
			skipValidation,
			visualCache,
		});
		const stagedSerapack = path.join(temporary, filename);
		const artifact = yield* writeSerapackFx(
			stagedSerapack,
			prepared.manifestPath,
			prepared.configPath,
			prepared.resources,
		);
		yield* fileSystem.remove(build, {
			force: true,
			recursive: true,
		});
		yield* fileSystem.makeDirectory(build);
		yield* fileSystem.rename(stagedSerapack, path.join(build, filename));
		return {
			...artifact,
			resources: prepared.resources.length,
			projectRevision: prepared.projectRevision,
		};
	}).pipe(
		Effect.ensuring(
			fileSystem
				.remove(temporary, {
					force: true,
					recursive: true,
				})
				.pipe(Effect.ignore),
		),
	);
	return {
		input: root,
		build,
		serapack: path.join(build, filename),
		filename,
		packageId: identity.packageId,
		projectRevision: artifact.projectRevision,
		version: identity.version,
		json: compilation.json,
		resources: artifact.resources,
		bytes: artifact.bytes,
		contentHash: artifact.contentHash,
		diagnostics: compilation.diagnostics,
	} as const;
});

export const packDirectoryFx = Effect.fn("packDirectoryFx")(function* (
	props: packDirectoryFx.Props,
) {
	const fileSystem = yield* FileSystem.FileSystem;
	const path = yield* Path.Path;
	const filesystemWrite = yield* createFilesystemWriteFx();
	const root = yield* fileSystem.realPath(path.resolve(props.input));
	return yield* filesystemWrite.withLockFx(
		path.join(root, "editor.lock"),
		packDirectoryUnlockedFx({
			...props,
			input: root,
		}),
	);
});
