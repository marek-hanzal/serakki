import { execFile } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { TestNodeServicesLayer } from "./fixture";
import { Effect } from "effect";
import { createFilesystemStudioProjectRepositoryFx } from "~studio/project-authoring/fx/createFilesystemStudioProjectRepositoryFx";
import { cliTestPayload } from "./fixture";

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

describe("serakki CLI", () => {
	it("discovers Studio projects only in the explicitly selected user data directory", async () => {
		const data = join(root, "selected profile");
		const repository = await Effect.runPromise(
			createFilesystemStudioProjectRepositoryFx({
				catalogPath: join(data, "projects.json"),
				projectsRoot: join(data, "projects"),
			}).pipe(Effect.provide(TestNodeServicesLayer)),
		);
		try {
			const project = await Effect.runPromise(
				repository.createProjectFx({
					version: {
						major: 1,
						minor: 0,
					},
					config: cliTestPayload.config,
					resources: cliTestPayload.resources,
				}),
			);
			await Effect.runPromise(repository.closeFx);
			const output = await execFileAsync(process.execPath, [
				".out/build/serakki.mjs",
				"project",
				"list",
				"--data",
				data,
			]);
			expect(output.stdout).toBe(
				`=== Projects\nProject: ${project.config.meta.title}\nProject ID: ${project.projectId}\n`,
			);
		} finally {
			await Effect.runPromise(repository.closeFx);
		}
	}, 15_000);
});
