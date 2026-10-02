import { Effect } from "effect";
import { mkdtemp, readFile, rm, writeFile, access } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { InstallationSchema } from "~electron/main/serapack/schema/InstallationSchema";
import { installSerapackFileFx } from "~electron/main/serapack/installSerapackFileFx";
import {
	createTestSerapack,
	testSerapackConfig,
} from "~test/serapack-support/fx/createTestSerapack";
import {
	encodeTestSerapackEnvelopeFx,
	encodeTestSerapackPayloadFx,
} from "~test/serapack-support/fx/testSerapackCodecFx";
import { createTestAvifBytes } from "~test/serapack-support/fn/createTestAvifBytes";
import { createTestOggOpusBytesFn } from "~test/game-config-resource/support/createTestOggOpusBytesFn";
import { SerakkiAppVersion } from "~shared/SerakkiAppMetadata";
import { readSerapackFileLayoutFx } from "~/serapack-artifact/fx/readSerapackFileLayoutFx";

let root = "";

beforeEach(async () => {
	root = await mkdtemp(join(tmpdir(), "serakki-install-"));
});

afterEach(async () => {
	await rm(root, {
		force: true,
		recursive: true,
	});
});

describe("installSerapackFileFx", () => {
	it("rejects Game content in Mini before extraction or reuse of a Game installation", async () => {
		const config = {
			...testSerapackConfig,
			meta: {
				...testSerapackConfig.meta,
				runtime: "game" as const,
			},
		};
		const serapackPath = join(root, "game.serapack");
		const installationsRoot = join(root, "installed");
		await writeFile(serapackPath, createTestSerapack(config));
		const props = {
			serapackPath,
			installationsRoot,
			expectedPackageId: config.meta.id,
		};

		await expect(
			Effect.runPromise(
				installSerapackFileFx({
					...props,
					runtime: "mini",
				}),
			),
		).rejects.toThrow("requires the Game runtime");
		await expect(access(installationsRoot)).rejects.toBeDefined();

		const installed = await Effect.runPromise(
			installSerapackFileFx({
				...props,
				runtime: "game",
			}),
		);
		expect(installed.config.meta.runtime).toBe("game");
		const resource = installed.resources[0]!;
		const bytes = await readFile(resource.path);
		await expect(
			Effect.runPromise(
				installSerapackFileFx({
					...props,
					runtime: "mini",
				}),
			),
		).rejects.toThrow("requires the Game runtime");
		expect(await readFile(resource.path)).toEqual(bytes);
	});

	it.each([
		".",
		"..",
	])("keeps package %s inside its encoded installation directory", async (packageId) => {
		const serapackPath = join(root, "source.serapack");
		const installationsRoot = join(root, "installed");
		await writeFile(serapackPath, createTestSerapack(undefined, packageId));
		const installed = await Effect.runPromise(
			installSerapackFileFx({
				runtime: "game",
				serapackPath,
				expectedPackageId: packageId,
				installationsRoot,
			}),
		);
		expect(installed.resources[0]?.path).toBe(
			join(
				installationsRoot,
				packageId === "." ? "%2E" : "%2E%2E",
				installed.contentHash,
				"resources",
				"000000",
			),
		);
	});

	it("rejects an AVIF with valid metadata but corrupt pixels before publishing an installation", async () => {
		const serapackPath = join(root, "corrupt.serapack");
		const bytes = createTestSerapack();
		await writeFile(serapackPath, bytes);
		const layout = await Effect.runPromise(readSerapackFileLayoutFx(serapackPath));
		// Keep the AVIF dimensions intact and corrupt compressed pixel data.
		const resource = layout.resources[0]!;
		bytes.fill(255, resource.offset + resource.length - 16, resource.offset + resource.length);
		await writeFile(serapackPath, bytes);
		const damaged = await Effect.runPromise(readSerapackFileLayoutFx(serapackPath));
		const installationsRoot = join(root, "installed");
		await expect(
			Effect.runPromise(
				installSerapackFileFx({
					runtime: "game",
					serapackPath,
					expectedPackageId: testSerapackConfig.meta.id,
					installationsRoot,
				}),
			),
		).rejects.toThrow("must decode as a valid AVIF");
		await expect(
			access(join(installationsRoot, "game%3Atest", damaged.contentHash)),
		).rejects.toBeDefined();
	});

	it("streams the first extraction and optimistically reuses its content-hash installation", async () => {
		const packageId = "package:installed";
		const serapackPath = join(root, "source.serapack");
		await writeFile(serapackPath, createTestSerapack(undefined, packageId));
		const installationsRoot = join(root, "installed");

		const first = await Effect.runPromise(
			installSerapackFileFx({
				runtime: "game",
				serapackPath,
				expectedPackageId: packageId,
				installationsRoot,
			}),
		);
		expect(first.resources).toHaveLength(2);
		const resourcePath = first.resources[0]?.path;
		if (resourcePath === undefined) throw new Error("Expected an installed resource.");
		await writeFile(resourcePath, "locally changed");
		const recordPath = join(dirname(dirname(resourcePath)), "installation.json");
		const record = InstallationSchema.parse(JSON.parse(await readFile(recordPath, "utf8")));
		record.config.meta.runtime = "game";
		await writeFile(recordPath, JSON.stringify(record));

		const second = await Effect.runPromise(
			installSerapackFileFx({
				runtime: "game",
				serapackPath,
				expectedPackageId: packageId,
				installationsRoot,
			}),
		);

		expect(second.config.meta.runtime).toBe("mini");
		expect(second.contentHash).toBe(first.contentHash);
		expect(second.resources[0]?.path).toBe(resourcePath);
		expect(await readFile(resourcePath, "utf8")).toBe("locally changed");
	});

	it("installs image, Music, and SFX resources through their native validators", async () => {
		const packageId = "package:audio";
		const payload = Effect.runSync(
			encodeTestSerapackPayloadFx({
				version: "1.0",
				serakki: SerakkiAppVersion,
				config: {
					...testSerapackConfig,
					meta: {
						...testSerapackConfig.meta,
						id: packageId,
					},
				},
				resources: [
					{
						uid: "hero",
						type: "image",
						bytes: createTestAvifBytes(),
					},
					{
						uid: "asset-water",
						type: "artwork",
						bytes: createTestAvifBytes(),
					},
					{
						uid: "theme",
						type: "music",
						bytes: createTestOggOpusBytesFn(),
					},
					{
						uid: "job-start",
						type: "sfx",
						bytes: createTestOggOpusBytesFn(),
					},
				],
			}),
		);
		const serapackPath = join(root, "audio.serapack");
		await writeFile(
			serapackPath,
			Effect.runSync(
				encodeTestSerapackEnvelopeFx({
					payload,
				}),
			),
		);

		const installed = await Effect.runPromise(
			installSerapackFileFx({
				runtime: "game",
				serapackPath,
				expectedPackageId: packageId,
				installationsRoot: join(root, "installed"),
			}),
		);

		expect(
			installed.resources.map(({ uid, type }) => ({
				uid,
				type,
			})),
		).toEqual([
			{
				uid: "hero",
				type: "image",
			},
			{
				uid: "asset-water",
				type: "artwork",
			},
			{
				uid: "theme",
				type: "music",
			},
			{
				uid: "job-start",
				type: "sfx",
			},
		]);
	});
});
