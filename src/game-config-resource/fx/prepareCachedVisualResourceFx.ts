import { createHash } from "node:crypto";
import { mkdir, mkdtemp, readFile, rename, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { Effect } from "effect";
import sharp from "sharp";

export namespace prepareCachedVisualResourceFx {
	export interface Cache {
		readonly directory: string;
		/** The caller fingerprints the code owning the conversion policy. */
		readonly version: string;
	}
	export interface Props {
		/** A supplied buffer is a caller-owned snapshot kept unchanged until this operation settles. */
		readonly source: string | Buffer;
		readonly cache: Cache;
		readonly recipe: unknown;
		readonly encodeFn: (source: Buffer) => Promise<Buffer>;
	}
	export interface Output {
		readonly cacheHit: boolean;
		readonly bytes: number;
		readonly contentHash: string;
		readonly body: Buffer;
		readonly cachePath: string | undefined;
	}
}

/** Reuses derived visual bytes only for the same source snapshot, policy and native encoder. */
export const prepareCachedVisualResourceFx = Effect.fn("prepareCachedVisualResourceFx")(
	({ source, cache, recipe, encodeFn }: prepareCachedVisualResourceFx.Props) =>
		Effect.tryPromise({
			try: async () => {
				const input = typeof source === "string" ? await readFile(source) : source;
				const key = createHash("sha256")
					.update(
						JSON.stringify([
							cache.version,
							recipe,
							sharp.versions,
						]),
					)
					.update(input)
					.digest("hex");
				const cached = join(cache.directory, `${key}.avif`);
				const checksum = `${cached}.sha256`;
				let output: Buffer | undefined;
				let contentHash: string | undefined;
				// A damaged derived entry is disposable; source media was admitted at import.
				try {
					const expected = await readFile(checksum, "utf8");
					const candidate = await readFile(cached);
					const actual = createHash("sha256").update(candidate).digest("hex");
					if (actual === expected) {
						output = candidate;
						contentHash = actual;
					}
				} catch {
					// Missing entries fall through to the owned resize.
				}
				const cacheHit = output !== undefined;
				output ??= await encodeFn(input);
				contentHash ??= createHash("sha256").update(output).digest("hex");
				let cachePath = cacheHit ? cached : undefined;
				if (!cacheHit) {
					let temporary: string | undefined;
					try {
						await mkdir(cache.directory, {
							recursive: true,
						});
						temporary = await mkdtemp(join(cache.directory, ".pending-"));
						await writeFile(join(temporary, "image"), output);
						await writeFile(join(temporary, "checksum"), contentHash);
						await rename(join(temporary, "image"), cached);
						await rename(join(temporary, "checksum"), checksum);
						cachePath = cached;
					} catch {
						// Read-only/full cache storage must not fail an otherwise valid build.
					} finally {
						if (temporary !== undefined)
							await rm(temporary, {
								recursive: true,
								force: true,
							}).catch(() => undefined);
					}
				}
				return {
					cacheHit,
					bytes: output.byteLength,
					contentHash,
					body: output,
					cachePath,
				} satisfies prepareCachedVisualResourceFx.Output;
			},
			catch: (cause) => cause,
		}),
);
