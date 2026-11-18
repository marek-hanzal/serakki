import { StudioTestUids as U } from "~test/project-authoring/support/studioTestPayload";
import { ProjectSchema } from "~/game-config-source/schema/ProjectSchema";
import { execFile } from "node:child_process";
import { readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { promisify } from "node:util";
import { Effect } from "effect";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import {
	createProjectTestHarness,
	type ProjectTestHarness,
} from "~test/project-authoring/filesystem/support/createProjectTestHarness";

import { readGameDirectoryFx } from "~/game-directory/fx/readGameDirectoryFx";
import { TestNodeServicesLayer } from "~test/support/layer/TestNodeServicesLayer";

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
			"--project",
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
			"--project",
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
	it("copies prepared Artwork after deleting build while compiling a fresh config, resource titles and revision", async () => {
		const root = await harness.createExternalProject("cli-prepared-visual");
		const prepared = join(root, "artwork", `${U.waterArtwork}.pack.avif`);
		const preparedBytes = Buffer.from("prepared artwork");
		await writeFile(prepared, preparedBytes);
		await runBuild(root);
		await rm(join(root, "build"), {
			recursive: true,
		});
		let revision = 0;
		await editSnapshotFn(root, (project) => {
			project.config.meta.title = "Fresh config";
			project.revision += 1;
			revision = project.revision;
			const artwork = project.resources.find(({ uid }) => uid === U.waterArtwork);
			if (artwork === undefined) throw new Error("Artwork is missing.");
			artwork.title = "Fresh Artwork";
		});
		await runBuild(root);
		expect(await readFile(join(root, "build", `${U.waterArtwork}.avif`))).toEqual(
			preparedBytes,
		);
		const output = await Effect.runPromise(
			readGameDirectoryFx({
				input: join(root, "build"),
			}).pipe(Effect.provide(TestNodeServicesLayer)),
		);
		expect(output.projectRevision).toBe(revision);
		expect(output.config.meta.title).toBe("Fresh config");
		expect(output.resources.find(({ uid }) => uid === U.waterArtwork)?.metadata.title).toBe(
			"Fresh Artwork",
		);
	}, 30_000);

	it("skips semantic checks only when build is explicitly trusted", async () => {
		const root = await harness.createExternalProject("cli-semantic-admission");
		await editSnapshotFn(root, (project) => {
			project.config.items[U.water].artwork.materialUid = 999991;
		});

		await expect(runValidate(root)).rejects.toBeDefined();
		await expect(runBuild(root)).rejects.toBeDefined();
		await expect(runBuild(root, true)).resolves.toMatchObject({
			stdout: expect.stringContaining("Building game"),
		});
	}, 30_000);
});
