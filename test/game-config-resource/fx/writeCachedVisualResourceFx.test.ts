import { createHash } from "node:crypto";
import { mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Effect } from "effect";
import sharp from "sharp";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { writeCachedVisualResourceFx } from "~/game-config-resource/fx/writeCachedVisualResourceFx";

let root = "";
let source = "";
beforeEach(async () => {
	root = await mkdtemp(join(tmpdir(), "serakki-visual-cache-"));
	source = join(root, "source.avif");
	await writeFile(
		source,
		await sharp({
			create: {
				width: 16,
				height: 16,
				channels: 4,
				background: "red",
			},
		})
			.avif({
				effort: 0,
			})
			.toBuffer(),
	);
});
afterEach(async () => {
	await rm(root, {
		recursive: true,
		force: true,
	});
});

it("reuses identical source bytes across locators and snapshots without invoking the encoder", async () => {
	const encodeFn = vi.fn((input: Buffer) =>
		sharp(input)
			.resize(8)
			.avif({
				effort: 0,
			})
			.toBuffer(),
	);
	const props = {
		source,
		cache: {
			directory: join(root, "cache"),
			version: "policy-a",
		},
		recipe: {
			width: 8,
		},
		encodeFn,
	};
	const first = join(root, "first.avif");
	const initial = await Effect.runPromise(
		writeCachedVisualResourceFx({
			...props,
			target: first,
		}),
	);
	const body = await readFile(first);
	expect(initial).toEqual({
		cacheHit: false,
		bytes: body.byteLength,
		contentHash: createHash("sha256").update(body).digest("hex"),
	});
	const otherSource = join(root, "other-source.avif");
	await writeFile(otherSource, await readFile(source));
	const second = join(root, "second.avif");
	expect(
		await Effect.runPromise(
			writeCachedVisualResourceFx({
				...props,
				source: await readFile(otherSource),
				target: second,
			}),
		),
	).toEqual({
		...initial,
		cacheHit: true,
	});
	expect(encodeFn).toHaveBeenCalledTimes(1);
	expect(await readFile(second)).toEqual(await readFile(first));
});

it.each([
	"source",
	"recipe",
	"version",
])("invalidates only the conversion whose %s changed", async (change) => {
	const encodeFn = vi.fn((input: Buffer) =>
		sharp(input)
			.avif({
				effort: 0,
			})
			.toBuffer(),
	);
	const cache = {
		directory: join(root, "cache"),
		version: "policy-a",
	};
	const props = {
		source,
		cache,
		recipe: {
			width: 8,
		},
		encodeFn,
	};
	await Effect.runPromise(
		writeCachedVisualResourceFx({
			...props,
			target: join(root, "first.avif"),
		}),
	);
	const untouchedSource = join(root, "untouched.avif");
	await sharp(source)
		.resize(12)
		.avif({
			effort: 0,
		})
		.toFile(untouchedSource);
	const untouched = {
		...props,
		source: untouchedSource,
	};
	await Effect.runPromise(
		writeCachedVisualResourceFx({
			...untouched,
			target: join(root, "untouched-first.avif"),
		}),
	);
	if (change === "source")
		await writeFile(
			source,
			await sharp({
				create: {
					width: 16,
					height: 16,
					channels: 4,
					background: "blue",
				},
			})
				.avif({
					effort: 0,
				})
				.toBuffer(),
		);
	const changed = {
		...props,
		cache:
			change === "version"
				? {
						...cache,
						version: "policy-b",
					}
				: cache,
		recipe: {
			width: change === "recipe" ? 4 : 8,
		},
		target: join(root, "changed.avif"),
	};
	expect(await Effect.runPromise(writeCachedVisualResourceFx(changed))).toMatchObject({
		cacheHit: false,
	});
	expect(
		await Effect.runPromise(
			writeCachedVisualResourceFx({
				...changed,
				target: join(root, "again.avif"),
			}),
		),
	).toMatchObject({
		cacheHit: true,
	});
	expect(
		await Effect.runPromise(
			writeCachedVisualResourceFx({
				...untouched,
				target: join(root, "untouched-again.avif"),
			}),
		),
	).toMatchObject({
		cacheHit: true,
	});
	expect(encodeFn).toHaveBeenCalledTimes(3);
});

it("rebuilds a damaged entry instead of serving a different valid AVIF", async () => {
	const encodeFn = vi.fn((input: Buffer) =>
		sharp(input)
			.resize(8)
			.avif({
				effort: 0,
			})
			.toBuffer(),
	);
	const cache = {
		directory: join(root, "cache"),
		version: "policy-a",
	};
	const props = {
		source,
		cache,
		recipe: {
			width: 8,
		},
		encodeFn,
	};
	const first = join(root, "first.avif");
	await Effect.runPromise(
		writeCachedVisualResourceFx({
			...props,
			target: first,
		}),
	);
	const entries = await readdir(cache.directory);
	const cached = entries.find((name) => name.endsWith(".avif"));
	expect(cached).toBeDefined();
	await writeFile(join(cache.directory, cached!), await readFile(source));
	const repaired = join(root, "repaired.avif");
	expect(
		await Effect.runPromise(
			writeCachedVisualResourceFx({
				...props,
				target: repaired,
			}),
		),
	).toMatchObject({
		cacheHit: false,
	});
	expect(await readFile(repaired)).toEqual(await readFile(first));
	expect(
		await Effect.runPromise(
			writeCachedVisualResourceFx({
				...props,
				target: join(root, "again.avif"),
			}),
		),
	).toMatchObject({
		cacheHit: true,
	});
	expect(encodeFn).toHaveBeenCalledTimes(2);
});

it("keeps a valid target when cache storage is unavailable, but never overwrites an owned target", async () => {
	const cachePath = join(root, "cache-is-a-file");
	await writeFile(cachePath, "unavailable cache");
	const target = join(root, "target.avif");
	const props = {
		source,
		target,
		cache: {
			directory: cachePath,
			version: "policy-a",
		},
		recipe: {},
		encodeFn: (input: Buffer) =>
			sharp(input)
				.avif({
					effort: 0,
				})
				.toBuffer(),
	};
	expect(await Effect.runPromise(writeCachedVisualResourceFx(props))).toMatchObject({
		cacheHit: false,
	});
	const original = await readFile(target);
	await expect(Effect.runPromise(writeCachedVisualResourceFx(props))).rejects.toThrow();
	expect(await readFile(target)).toEqual(original);
});

it("encodes the exact source snapshot used to identify its cache entry", async () => {
	const original = await readFile(source);
	const cache = {
		directory: join(root, "cache"),
		version: "policy-a",
	};
	const target = join(root, "first.avif");
	await Effect.runPromise(
		writeCachedVisualResourceFx({
			source,
			target,
			cache,
			recipe: {},
			encodeFn: async (input) => {
				await writeFile(source, "external replacement");
				return input;
			},
		}),
	);
	expect(await readFile(target)).toEqual(original);
	await writeFile(source, original);
	const encodeFn = vi.fn(async (input: Buffer) => input);
	expect(
		await Effect.runPromise(
			writeCachedVisualResourceFx({
				source,
				target: join(root, "second.avif"),
				cache,
				recipe: {},
				encodeFn,
			}),
		),
	).toMatchObject({
		cacheHit: true,
	});
	expect(encodeFn).not.toHaveBeenCalled();
});
