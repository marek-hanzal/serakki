import { createHash } from "node:crypto";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Effect } from "effect";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { prepareCachedVisualResourceFx } from "~/game-config-resource/fx/prepareCachedVisualResourceFx";

let root = "";
let source = "";
beforeEach(async () => {
	root = await mkdtemp(join(tmpdir(), "serakki-visual-cache-"));
	source = join(root, "source.bin");
	await writeFile(source, "source bytes");
});
afterEach(async () => {
	await rm(root, {
		recursive: true,
		force: true,
	});
});

it("reuses identical source bytes across locators without invoking the encoder", async () => {
	const encodeFn = vi.fn(async (input: Buffer) =>
		Buffer.concat([
			input,
			Buffer.from(" encoded"),
		]),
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
	const initial = await Effect.runPromise(prepareCachedVisualResourceFx(props));
	expect(initial).toMatchObject({
		cacheHit: false,
		bytes: initial.body.byteLength,
		contentHash: createHash("sha256").update(initial.body).digest("hex"),
	});
	expect(initial.cachePath).toBeDefined();
	expect(await readFile(initial.cachePath!)).toEqual(initial.body);
	const otherSource = join(root, "other-source.bin");
	await writeFile(otherSource, await readFile(source));
	const reused = await Effect.runPromise(
		prepareCachedVisualResourceFx({
			...props,
			source: await readFile(otherSource),
		}),
	);
	expect(reused).toEqual({
		...initial,
		cacheHit: true,
	});
	expect(encodeFn).toHaveBeenCalledTimes(1);
});

it.each([
	"source",
	"recipe",
	"version",
])("invalidates only the conversion whose %s changed", async (change) => {
	const encodeFn = vi.fn(async (input: Buffer) => input);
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
	await Effect.runPromise(prepareCachedVisualResourceFx(props));
	const untouched = {
		...props,
		source: Buffer.from("untouched bytes"),
	};
	await Effect.runPromise(prepareCachedVisualResourceFx(untouched));
	if (change === "source") await writeFile(source, "updated bytes");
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
	};
	expect(await Effect.runPromise(prepareCachedVisualResourceFx(changed))).toMatchObject({
		cacheHit: false,
	});
	expect(await Effect.runPromise(prepareCachedVisualResourceFx(changed))).toMatchObject({
		cacheHit: true,
	});
	expect(await Effect.runPromise(prepareCachedVisualResourceFx(untouched))).toMatchObject({
		cacheHit: true,
	});
	expect(encodeFn).toHaveBeenCalledTimes(3);
});

it("rebuilds a disposable cache entry whose bytes no longer match its checksum", async () => {
	const encodeFn = vi.fn(async (input: Buffer) => input);
	const props = {
		source,
		cache: {
			directory: join(root, "cache"),
			version: "policy-a",
		},
		recipe: {},
		encodeFn,
	};
	const initial = await Effect.runPromise(prepareCachedVisualResourceFx(props));
	await writeFile(initial.cachePath!, "damaged cache bytes");
	const repaired = await Effect.runPromise(prepareCachedVisualResourceFx(props));
	expect(repaired.cacheHit).toBe(false);
	expect(repaired.body).toEqual(initial.body);
	expect(await readFile(repaired.cachePath!)).toEqual(initial.body);
	expect(await Effect.runPromise(prepareCachedVisualResourceFx(props))).toMatchObject({
		cacheHit: true,
	});
	expect(encodeFn).toHaveBeenCalledTimes(2);
});

it("returns usable bytes when cache storage is unavailable", async () => {
	const cacheDirectory = join(root, "cache-is-a-file");
	await writeFile(cacheDirectory, "unavailable cache");
	const result = await Effect.runPromise(
		prepareCachedVisualResourceFx({
			source,
			cache: {
				directory: cacheDirectory,
				version: "policy-a",
			},
			recipe: {},
			encodeFn: async (input) => input,
		}),
	);
	expect(result.cacheHit).toBe(false);
	expect(result.cachePath).toBeUndefined();
	expect(result.body).toEqual(await readFile(source));
});
