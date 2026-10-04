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
import { SerakkiAppVersion } from "~shared/SerakkiAppMetadata";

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
		expect(first.resources.map(({ metadata }) => metadata)).toEqual([
			{
				title: "Hero",
			},
			{
				title: "Water",
			},
		]);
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
		expect(second.resources).toEqual(first.resources);
		expect(second.resources[0]?.path).toBe(resourcePath);
		expect(await readFile(resourcePath, "utf8")).toBe("locally changed");
	});

	it("preserves opaque image, Artwork, Music, and SFX bodies without media validation", async () => {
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
						metadata: {
							title: "Hero",
						},
						bytes: new Uint8Array([
							1,
							2,
							3,
						]),
					},
					{
						uid: "asset-water",
						type: "artwork",
						metadata: {
							title: "Water",
						},
						bytes: new Uint8Array([
							4,
							5,
						]),
					},
					{
						uid: "theme",
						type: "music",
						metadata: {
							title: "Theme",
						},
						bytes: new Uint8Array([
							6,
						]),
					},
					{
						uid: "job-start",
						type: "sfx",
						metadata: {
							title: "Job start",
						},
						bytes: new Uint8Array(),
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
			await Promise.all(installed.resources.map((resource) => readFile(resource.path))),
		).toEqual([
			Buffer.from([
				1,
				2,
				3,
			]),
			Buffer.from([
				4,
				5,
			]),
			Buffer.from([
				6,
			]),
			Buffer.alloc(0),
		]);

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
