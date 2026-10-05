import { serializeGameConfigFn } from "~/game-config/fn/serializeGameConfigFn";
import { execFile } from "node:child_process";
import { readFile, readdir, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { promisify } from "node:util";
import { Effect } from "effect";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import {
	createProjectTestHarness,
	type ProjectTestHarness,
} from "~test/project-authoring/filesystem/support/createProjectTestHarness";
import { createTestAvifBytes } from "~test/serapack-support/fn/createTestAvifBytes";
import sharp from "sharp";
import { readSerapackFileLayoutFx } from "~/serapack-artifact/fx/readSerapackFileLayoutFx";
import {
	decodeTestSerapackEnvelopeFx,
	decodeTestSerapackPayloadFx,
} from "~test/serapack-support/fx/testSerapackCodecFx";

const execFileAsync = promisify(execFile);
let harness: ProjectTestHarness;

beforeEach(async () => {
	harness = await createProjectTestHarness("serakki-cli-pack-current-");
});

afterEach(async () => harness.close());

const runPack = (root: string, silent = false, skipValidation = false) =>
	execFileAsync(
		process.execPath,
		[
			"node_modules/tsx/dist/cli.mjs",
			"src/serakki-cli/serakki.ts",
			"game",
			"pack",
			root,
			...(silent
				? [
						"--silent",
					]
				: []),
			...(skipValidation
				? [
						"--skip-validation",
					]
				: []),
		],
		{
			env: process.env,
		},
	);

const runValidate = (root: string, silent = false) =>
	execFileAsync(
		process.execPath,
		[
			"node_modules/tsx/dist/cli.mjs",
			"src/serakki-cli/serakki.ts",
			"game",
			"validate",
			root,
			...(silent
				? [
						"--silent",
					]
				: []),
		],
		{
			env: process.env,
		},
	);

describe("game pack CLI", () => {
	it("reuses resized Artwork after deleting build while compiling fresh config, sidecars and revision", async () => {
		const root = await harness.createExternalProject("cli-resize-cache");
		await writeFile(
			join(root, "artwork", "item-water.avif"),
			await sharp({
				create: {
					width: 520,
					height: 520,
					channels: 4,
					background: "red",
				},
			})
				.avif({
					lossless: true,
					effort: 0,
				})
				.toBuffer(),
		);
		expect((await runPack(root)).stdout).toContain("0 hits, 1 conversions");
		const cacheDirectory = join(root, ".serakki-cache", "artwork");
		const entries = await readdir(cacheDirectory);
		expect(entries.filter((entry) => entry.endsWith(".avif"))).toHaveLength(1);
		await rm(join(root, "build"), {
			recursive: true,
		});
		const gamePath = join(root, "game.json");
		const game = JSON.parse(await readFile(gamePath, "utf8"));
		game.meta.title = "Fresh config";
		await writeFile(gamePath, JSON.stringify(game));
		const markerPath = join(root, "project.json");
		const marker = JSON.parse(await readFile(markerPath, "utf8"));
		marker.revision += 1;
		await writeFile(markerPath, JSON.stringify(marker));
		await writeFile(
			join(root, "artwork", "item-water.json"),
			JSON.stringify({
				title: "Fresh Artwork",
			}),
		);
		expect((await runPack(root)).stdout).toContain("1 hits, 0 conversions");
		expect(await readdir(cacheDirectory)).toEqual(entries);
		const artifact = join(root, "build", "cli-resize-cache.serapack");
		const layout = await Effect.runPromise(readSerapackFileLayoutFx(artifact));
		expect(layout.manifest.projectRevision).toBe(marker.revision);
		const envelope = Effect.runSync(decodeTestSerapackEnvelopeFx(await readFile(artifact)));
		const payload = Effect.runSync(decodeTestSerapackPayloadFx(envelope.payload));
		expect(payload.config.meta.title).toBe("Fresh config");
		expect(payload.resources.find(({ uid }) => uid === "item-water")?.metadata.title).toBe(
			"Fresh Artwork",
		);
		expect(await readFile(join(root, ".gitignore"), "utf8")).toContain("/.serakki-cache/\n");
	}, 30_000);
	it("builds the current project directly before and after saved changes", async () => {
		const repository = await harness.openRepository();
		const project = await harness.createProject(repository, "cli-pack-head");
		const root = await Effect.runPromise(repository.readProjectRootFx(project.projectId));
		if (root === null) throw new Error("Project root is missing.");
		await expect(runValidate(root)).resolves.toMatchObject({
			stdout: expect.stringContaining("Validated"),
		});

		const built = await runPack(root);
		expect(built.stdout).toContain("Building Serapack v1.0.");

		await Effect.runPromise(
			repository.replaceConfigFx({
				config: serializeGameConfigFn({
					...project.config,
					meta: {
						...project.config.meta,
						title: "Dirty",
					},
				}),
				expectedRevision: project.revision,
				projectId: project.projectId,
			}),
		);
		expect((await runPack(root)).stdout).toContain("Building Serapack v1.0.");
	}, 30_000);

	it("can suppress warning diagnostics without hiding validation success", async () => {
		const root = await harness.createExternalProject("cli-silent-warning");
		await writeFile(join(root, "artwork", "unused.avif"), createTestAvifBytes());
		await writeFile(
			join(root, "artwork", "unused.json"),
			JSON.stringify({
				title: "Unused",
			}),
		);

		const visible = await runValidate(root);
		expect(visible.stderr).toContain("WARNING resource:unused");
		expect(visible.stdout).toContain("Validated");

		const silent = await runValidate(root, true);
		expect(silent.stderr).not.toContain("WARNING resource:unused");
		expect(silent.stdout).toContain("Validated");

		const packed = await runPack(root, true);
		expect(packed.stderr).not.toContain("WARNING resource:unused");
		expect(packed.stdout).toContain("Building Serapack");
	}, 30_000);

	it("trusts imported Image bytes during config validation and packing", async () => {
		const root = await harness.createExternalProject("cli-media-admission");
		await writeFile(join(root, "image", "broken.avif"), "not a AVIF");
		await writeFile(join(root, "image", "broken.json"), '{"title":"Broken"}');

		await expect(runValidate(root)).resolves.toMatchObject({
			stdout: expect.stringContaining("Validated"),
		});
		await expect(runPack(root)).resolves.toMatchObject({
			stdout: expect.stringContaining("Building Serapack"),
		});
		await expect(runPack(root, false, true)).resolves.toMatchObject({
			stdout: expect.stringContaining("Building Serapack"),
		});
	}, 30_000);

	it("skips semantic checks only when pack is explicitly trusted", async () => {
		const root = await harness.createExternalProject("cli-semantic-admission");
		const gamePath = join(root, "game.json");
		const game = JSON.parse(await readFile(gamePath, "utf8"));
		await writeFile(
			gamePath,
			JSON.stringify({
				...game,
				start: {
					...game.start,
					spaces: [],
				},
			}),
		);

		await expect(runValidate(root)).rejects.toBeDefined();
		await expect(runPack(root)).rejects.toBeDefined();
		await expect(runPack(root, false, true)).resolves.toMatchObject({
			stdout: expect.stringContaining("Building Serapack"),
		});
	}, 30_000);
});
