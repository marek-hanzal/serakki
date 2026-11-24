import { rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { Effect } from "effect";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { importStudioSelectedResourceFilesFx } from "~studio/resource-authoring/fx/importStudioSelectedResourceFilesFx";
import { createTestPngBytes } from "~test/game-directory-support/fn/createTestPngBytes";
import {
	createProjectTestHarness,
	type ProjectTestHarness,
} from "~test/project-authoring/filesystem/support/createProjectTestHarness";

vi.mock("node:fs/promises", async (importOriginal) => {
	const original = await importOriginal<typeof import("node:fs/promises")>();
	return {
		...original,
		rm: vi.fn(original.rm),
	};
});
const nativeFs = await vi.importActual<typeof import("node:fs/promises")>("node:fs/promises");
const abandonedRoots: string[] = [];
let harness: ProjectTestHarness;
beforeEach(async () => {
	harness = await createProjectTestHarness("serakki-import-lifecycle-");
});
afterEach(async () => {
	for (const root of abandonedRoots.splice(0))
		await nativeFs.rm(root, {
			recursive: true,
			force: true,
		});
	await harness.close();
});

const rejectCleanupFn = () =>
	vi.mocked(rm).mockImplementationOnce(async (path) => {
		abandonedRoots.push(String(path));
		throw Object.assign(new Error("cleanup denied"), {
			code: "EACCES",
		});
	});

describe("resource import staging ownership", () => {
	it("publishes an accepted import even when best-effort staging cleanup is rejected", async () => {
		const repository = await harness.openRepository();
		const project = await harness.createProject(repository);
		const source = join(harness.temporaryDirectory, "gem.png");
		await writeFile(source, createTestPngBytes());
		rejectCleanupFn();
		const imported = await Effect.runPromise(
			importStudioSelectedResourceFilesFx({
				files: [
					{
						name: "gem.png",
						path: source,
					},
				],
				projectId: project.projectId,
				repository,
				type: "artwork",
			}),
		);
		expect(imported.project.revision).toBeGreaterThan(project.revision);
		expect(imported.resources).toHaveLength(1);
		expect(await Effect.runPromise(repository.readProjectFx(project.projectId))).toEqual(
			imported.project,
		);
	});
});
