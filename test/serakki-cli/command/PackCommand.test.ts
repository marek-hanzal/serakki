import { serializeGameConfigFn } from "~/game-config/fn/serializeGameConfigFn";
import { execFile } from "node:child_process";
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { promisify } from "node:util";
import { Effect } from "effect";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import {
	createProjectTestHarness,
	type ProjectTestHarness,
} from "~test/project-authoring/filesystem/support/createProjectTestHarness";
import { createTestAvifBytes } from "~test/serapack-support/fn/createTestAvifBytes";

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
