import { execFile } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { TestNodeServicesLayer } from "~test/support/layer/TestNodeServicesLayer";
import { Effect } from "effect";
import { createFilesystemStudioProjectRepositoryFx } from "~/project-authoring/fx/createFilesystemStudioProjectRepositoryFx";
import { parseVersionFn } from "~/game-version/fn/parseVersionFn";
import { studioTestPayload } from "~test/project-authoring/support/studioTestPayload";

const readRejectedOutputFn = (
	cause: unknown,
): {
	readonly stderr: string;
	readonly stdout: string;
} => {
	if (typeof cause !== "object" || cause === null) {
		throw new Error("Expected CLI rejection with captured output.", {
			cause,
		});
	}
	if (!("stderr" in cause) || typeof cause.stderr !== "string") {
		throw new Error("Expected CLI rejection stderr.", {
			cause,
		});
	}
	if (!("stdout" in cause) || typeof cause.stdout !== "string") {
		throw new Error("Expected CLI rejection stdout.", {
			cause,
		});
	}
	return {
		stderr: cause.stderr,
		stdout: cause.stdout,
	};
};

const execFileAsync = promisify(execFile);
let root = "";

beforeEach(async () => {
	root = await mkdtemp(join(tmpdir(), "serakki-cli-"));
});

afterEach(async () => {
	await rm(root, {
		force: true,
		recursive: true,
	});
});

describe("game incident CLI", () => {
	it("discovers Studio projects only in the explicitly selected user data directory", async () => {
		const data = join(root, "selected profile");
		const repository = await Effect.runPromise(
			createFilesystemStudioProjectRepositoryFx({
				catalogPath: join(data, "studio", "projects.json"),
				projectsRoot: join(data, "studio", "projects"),
			}).pipe(Effect.provide(TestNodeServicesLayer)),
		);
		try {
			const project = await Effect.runPromise(
				repository.createProjectFx({
					version: parseVersionFn(studioTestPayload.version),
					config: studioTestPayload.config,
					resources: studioTestPayload.resources,
				}),
			);
			await Effect.runPromise(repository.closeFx);
			const output = await execFileAsync(process.execPath, [
				"node_modules/tsx/dist/cli.mjs",
				"src/serakki-cli/serakki.ts",
				"project",
				"list",
				"--data",
				data,
			]);
			expect(output.stdout).toBe(
				`=== Projects\nProject: ${project.title}\nProject ID: ${project.projectId}\n`,
			);
		} finally {
			await Effect.runPromise(repository.closeFx);
		}
	}, 15_000);
	it("reports invalid replay requests without framework stacks or physical paths", async () => {
		const missingIncident = join(root, "missing-incident");
		const runRejectedReplayFn = async (args: readonly string[]) =>
			execFileAsync(
				process.execPath,
				[
					"node_modules/tsx/dist/cli.mjs",
					"src/serakki-cli/serakki.ts",
					"game",
					"replay",
					...args,
				],
				{
					env: process.env,
				},
			).catch(readRejectedOutputFn);
		const invalidTimeout = await runRejectedReplayFn([
			"--incident",
			missingIncident,
			"--until-fatal",
			"--timeout-ms",
			"0",
		]);
		const missingInput = await runRejectedReplayFn([
			"--incident",
			missingIncident,
			"--until-fatal",
			"--timeout-ms",
			"10",
		]);
		const invalidTimeoutOutput = `${invalidTimeout.stdout}${invalidTimeout.stderr}`;
		const missingInputOutput = `${missingInput.stdout}${missingInput.stderr}`;

		expect(invalidTimeoutOutput).toContain("--timeout-ms must be between 1 and 300000");
		expect(missingInputOutput).toContain("Could not read the replay game");
		for (const output of [
			invalidTimeoutOutput,
			missingInputOutput,
		]) {
			expect(output).not.toContain(root);
			expect(output).not.toContain("app.asar");
			expect(output).not.toContain("file:///");
			expect(output).not.toMatch(/\n\s+at\s/u);
		}
	}, 15_000);
});
