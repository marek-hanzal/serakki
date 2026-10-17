import { ProjectSchema } from "~/game-config-source/schema/ProjectSchema";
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
import { createTestAvifBytes } from "~test/game-directory-support/fn/createTestAvifBytes";
import sharp from "sharp";
import { readGameDirectoryFx } from "~/game-directory/fx/readGameDirectoryFx";
import * as NodeServices from "@effect/platform-node/NodeServices";

const execFileAsync = promisify(execFile);
let harness: ProjectTestHarness;

beforeEach(async () => {
	harness = await createProjectTestHarness("serakki-cli-pack-current-");
});

afterEach(async () => harness.close());

const runBuild = (root: string, silent = false, skipValidation = false) =>
	execFileAsync(
		process.execPath,
		[
			"node_modules/tsx/dist/cli.mjs",
			"src/serakki-cli/serakki.ts",
			"game",
			"build",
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

const editSnapshotFn = async (root: string, changeFn: (project: ProjectSchema.Type) => void) => {
	const file = join(root, "project.json");
	const project = ProjectSchema.parse(JSON.parse(await readFile(file, "utf8")));
	changeFn(project);
	await writeFile(file, JSON.stringify(project));
};

describe("game build CLI", () => {
	it("reuses resized Artwork after deleting build while compiling a fresh config, resource titles and revision", async () => {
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
		expect((await runBuild(root)).stdout).toContain("0 hits, 1 conversions");
		const cacheDirectory = join(root, ".serakki-cache", "artwork");
		const entries = await readdir(cacheDirectory);
		expect(entries.filter((entry) => entry.endsWith(".avif"))).toHaveLength(1);
		await rm(join(root, "build"), {
			recursive: true,
		});
		let revision = 0;
		await editSnapshotFn(root, (project) => {
			project.config.meta.title = "Fresh config";
			project.revision += 1;
			revision = project.revision;
			const artwork = project.resources.find(({ uid }) => uid === "item-water");
			if (artwork === undefined) throw new Error("Artwork is missing.");
			artwork.title = "Fresh Artwork";
		});
		expect((await runBuild(root)).stdout).toContain("1 hits, 0 conversions");
		expect(await readdir(cacheDirectory)).toEqual(entries);
		const output = await Effect.runPromise(
			readGameDirectoryFx({
				input: join(root, "build"),
			}).pipe(Effect.provide(NodeServices.layer)),
		);
		expect(output.projectRevision).toBe(revision);
		expect(output.config.meta.title).toBe("Fresh config");
		expect(output.resources.find(({ uid }) => uid === "item-water")?.metadata.title).toBe(
			"Fresh Artwork",
		);
	}, 30_000);
	it("builds the current project directly before and after saved changes", async () => {
		const repository = await harness.openRepository();
		const project = await harness.createProject(repository, "cli-pack-head");
		const root = await Effect.runPromise(repository.readProjectRootFx(project.projectId));
		if (root === null) throw new Error("Project root is missing.");
		await expect(runValidate(root)).resolves.toMatchObject({
			stdout: expect.stringContaining("Validated"),
		});

		const built = await runBuild(root);
		expect(built.stdout).toContain("Building game v1.0.");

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
		await Effect.runPromise(repository.awaitIdleFx);
		expect((await runBuild(root)).stdout).toContain("Building game v1.0.");
	}, 30_000);

	it("can suppress warning diagnostics without hiding validation success", async () => {
		const root = await harness.createExternalProject("cli-silent-warning");
		await writeFile(join(root, "artwork", "unused.avif"), createTestAvifBytes());
		await editSnapshotFn(root, (project) => {
			project.resources.push({
				uid: "unused",
				type: "artwork",
				title: "Unused",
			});
		});

		const visible = await runValidate(root);
		expect(visible.stderr).toContain("WARNING resource:unused");
		expect(visible.stdout).toContain("Validated");

		const silent = await runValidate(root, true);
		expect(silent.stderr).not.toContain("WARNING resource:unused");
		expect(silent.stdout).toContain("Validated");

		const packed = await runBuild(root, true);
		expect(packed.stderr).not.toContain("WARNING resource:unused");
		expect(packed.stdout).toContain("Building game");
	}, 30_000);

	it("trusts imported Image bytes during config validation and building", async () => {
		const root = await harness.createExternalProject("cli-media-admission");
		await writeFile(join(root, "image", "broken.avif"), "not a AVIF");
		await editSnapshotFn(root, (project) => {
			project.resources.push({
				uid: "broken",
				type: "image",
				title: "Broken",
			});
		});

		await expect(runValidate(root)).resolves.toMatchObject({
			stdout: expect.stringContaining("Validated"),
		});
		await expect(runBuild(root)).resolves.toMatchObject({
			stdout: expect.stringContaining("Building game"),
		});
		await expect(runBuild(root, false, true)).resolves.toMatchObject({
			stdout: expect.stringContaining("Building game"),
		});
	}, 30_000);

	it("skips semantic checks only when build is explicitly trusted", async () => {
		const root = await harness.createExternalProject("cli-semantic-admission");
		await editSnapshotFn(root, (project) => {
			project.config.start.spaces = [];
		});

		await expect(runValidate(root)).rejects.toBeDefined();
		await expect(runBuild(root)).rejects.toBeDefined();
		await expect(runBuild(root, false, true)).resolves.toMatchObject({
			stdout: expect.stringContaining("Building game"),
		});
	}, 30_000);
});
