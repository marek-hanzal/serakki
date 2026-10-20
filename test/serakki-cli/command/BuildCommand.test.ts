import { ProjectSchema } from "~/game-config-source/schema/ProjectSchema";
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

import { createTestImage } from "~test/image-processing/testImage";
import { readGameDirectoryFx } from "~/game-directory/fx/readGameDirectoryFx";
import * as NodeServices from "@effect/platform-node/NodeServices";

const execFileAsync = promisify(execFile);
let harness: ProjectTestHarness;

beforeEach(async () => {
	harness = await createProjectTestHarness("serakki-cli-pack-current-");
});

afterEach(async () => harness.close());

const runBuild = (root: string, skipValidation = false) =>
	execFileAsync(
		process.execPath,
		[
			"node_modules/tsx/dist/cli.mjs",
			"src/serakki-cli/serakki.ts",
			"game",
			"build",
			root,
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

const runValidate = (root: string) =>
	execFileAsync(
		process.execPath,
		[
			"node_modules/tsx/dist/cli.mjs",
			"src/serakki-cli/serakki.ts",
			"game",
			"validate",
			root,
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
			await createTestImage({
				width: 520,
				height: 520,
				format: "avif",
				color: [
					255,
					0,
					0,
					255,
				],
			}),
		);
		expect((await runBuild(root)).stdout).toContain("0 hits, 1 conversions");
		const cacheDirectory = join(root, ".serakki-cache", "artwork-jsquash");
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

	it("skips semantic checks only when build is explicitly trusted", async () => {
		const root = await harness.createExternalProject("cli-semantic-admission");
		await editSnapshotFn(root, (project) => {
			project.config.start.spaces = [];
		});

		await expect(runValidate(root)).rejects.toBeDefined();
		await expect(runBuild(root)).rejects.toBeDefined();
		await expect(runBuild(root, true)).resolves.toMatchObject({
			stdout: expect.stringContaining("Building game"),
		});
	}, 30_000);
});
