import { createHash } from "node:crypto";
import { mkdir, mkdtemp, readFile, rename, rm, stat, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { Effect } from "effect";
import sharp from "sharp";
import { VisualResourceLimits } from "../constant/VisualResourceLimits";

export namespace writeCachedVisualResourceFx {
	export interface Cache {
		readonly directory: string;
		/** The caller fingerprints the code owning the conversion policy. */
		readonly version: string;
	}
	export interface Props {
		readonly source: string;
		readonly target: string;
		readonly cache: Cache;
		readonly recipe: unknown;
		readonly encodeFn: (source: Buffer) => Promise<Buffer>;
	}
}

/** Reuses derived visual bytes only for the same source snapshot, policy and native encoder. */
export const writeCachedVisualResourceFx = Effect.fn("writeCachedVisualResourceFx")(
	({ source, target, cache, recipe, encodeFn }: writeCachedVisualResourceFx.Props) =>
		Effect.tryPromise({
			try: async () => {
				if ((await stat(source)).size > VisualResourceLimits.maxBytes)
					throw new Error("Visual cache source exceeds the byte limit.");
				const input = await readFile(source);
				if (input.byteLength > VisualResourceLimits.maxBytes)
					throw new Error("Visual cache source exceeds the byte limit.");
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
				// Cache damage and misses never relax source admission or prevent a fresh conversion.
				try {
					if (
						(await stat(cached)).size <= VisualResourceLimits.maxBytes &&
						(await stat(checksum)).size === 64
					) {
						const expected = await readFile(checksum, "utf8");
						const candidate = await readFile(cached);
						if (
							candidate.byteLength <= VisualResourceLimits.maxBytes &&
							createHash("sha256").update(candidate).digest("hex") === expected
						)
							output = candidate;
					}
				} catch {
					// The cache is disposable; the owned target write remains fallible below.
				}
				const cacheHit = output !== undefined;
				output ??= await encodeFn(input);
				if (output.byteLength > VisualResourceLimits.maxBytes)
					throw new Error("Visual cache output exceeds the byte limit.");
				await writeFile(target, output, {
					flag: "wx",
				});
				if (!cacheHit) {
					let temporary: string | undefined;
					try {
						await mkdir(cache.directory, {
							recursive: true,
						});
						temporary = await mkdtemp(join(cache.directory, ".pending-"));
						await writeFile(join(temporary, "image"), output);
						await writeFile(
							join(temporary, "checksum"),
							createHash("sha256").update(output).digest("hex"),
						);
						await rename(join(temporary, "image"), cached);
						await rename(join(temporary, "checksum"), checksum);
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
				};
			},
			catch: (cause) => cause,
		}),
);
