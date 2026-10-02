import * as NodeServices from "@effect/platform-node/NodeServices";
import { Effect, FileSystem, Path } from "effect";
import sharp from "sharp";
import { describe, expect, it } from "vitest";

import { optimizeWebpResourceFileFx } from "~/game-config-resource/fx/optimizeWebpResourceFileFx";

const pixels = Uint8Array.of(240, 120, 60, 0, 12, 34, 56, 255, 90, 80, 70, 128, 0, 0, 0, 0);

describe("WebP resource file optimization", () => {
	it("preserves geometry and decoded RGBA while stripping metadata without growing the source", async () => {
		await Effect.runPromise(
			Effect.scoped(
				Effect.gen(function* () {
					const fileSystem = yield* FileSystem.FileSystem;
					const path = yield* Path.Path;
					const root = yield* fileSystem.makeTempDirectoryScoped();
					const source = path.join(root, "source.webp");
					const original = yield* Effect.promise(() =>
						sharp(pixels, {
							raw: {
								channels: 4,
								height: 2,
								width: 2,
							},
						})
							.withMetadata()
							.webp({
								lossless: true,
								exact: true,
								effort: 0,
							})
							.toBuffer(),
					);
					yield* fileSystem.writeFile(source, original);

					const first = yield* optimizeWebpResourceFileFx(
						source,
						path.join(root, "first"),
						"dirty",
					);
					const metadata = yield* Effect.promise(() => sharp(first.path).metadata());
					const decoded = yield* Effect.promise(() =>
						sharp(first.path).ensureAlpha().raw().toBuffer(),
					);

					expect(metadata).toMatchObject({
						channels: 4,
						height: 2,
						width: 2,
					});
					expect(decoded).toEqual(Buffer.from(pixels));
					expect(first.changed).toBe(true);
					expect(first.optimizedBytes).toBeLessThan(first.originalBytes);

					const second = yield* optimizeWebpResourceFileFx(
						first.path,
						path.join(root, "second"),
						"dirty",
					);
					expect(second.changed).toBe(false);
				}),
			).pipe(Effect.provide(NodeServices.layer)),
		);
	});

	it("keeps an already compact lossy source when lossless re-encoding would grow it", async () => {
		await Effect.runPromise(
			Effect.scoped(
				Effect.gen(function* () {
					const fs = yield* FileSystem.FileSystem;
					const path = yield* Path.Path;
					const root = yield* fs.makeTempDirectoryScoped();
					const source = path.join(root, "compact.webp");
					const noise = Uint8Array.from(
						{
							length: 32 * 32 * 4,
						},
						(_, index) => (index % 4 === 3 ? 255 : (index * 53 + index * index) % 256),
					);
					const bytes = yield* Effect.promise(() =>
						sharp(noise, {
							raw: {
								channels: 4,
								width: 32,
								height: 32,
							},
						})
							.webp({
								quality: 40,
							})
							.toBuffer(),
					);
					yield* fs.writeFile(source, bytes);
					const result = yield* optimizeWebpResourceFileFx(
						source,
						path.join(root, "optimized"),
						"compact",
					);
					expect(result).toMatchObject({
						changed: false,
						path: source,
						optimizedBytes: bytes.byteLength,
					});
					expect(Buffer.from(yield* fs.readFile(result.path))).toEqual(bytes);
				}),
			).pipe(Effect.provide(NodeServices.layer)),
		);
	});
});
