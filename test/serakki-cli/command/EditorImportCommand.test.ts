import * as NodeServices from "@effect/platform-node/NodeServices";
import { writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { Effect } from "effect";
import { Command } from "effect/cli";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { EditorImportCommand } from "~/serakki-cli/command/EditorImportCommand";
import { createTestPngBytes } from "~test/game-directory-support/fn/createTestPngBytes";
import {
	createProjectTestHarness,
	type ProjectTestHarness,
} from "~test/project-authoring/filesystem/support/createProjectTestHarness";

const paths = vi.hoisted(() => ({
	root: "",
	catalog: "",
	projects: "",
	runtime: "",
}));
vi.mock("~/application-data/fx/resolveSerakkiUserDataPathsFx", () => ({
	resolveSerakkiUserDataPathsFx: Effect.sync(() => ({
		editor: paths,
	})),
}));

let harness: ProjectTestHarness;
beforeEach(async () => {
	harness = await createProjectTestHarness("serakki-standalone-import-");
	paths.root = dirname(harness.catalogPath);
	paths.runtime = join(paths.root, "runtime.json");
	paths.catalog = harness.catalogPath;
	paths.projects = harness.projectsRoot;
});
afterEach(async () => harness.close());

it("keeps CLI import fully standalone when no application endpoint exists", async () => {
	const repository = await harness.openRepository();
	const project = await harness.createProject(repository);
	await harness.closeRepository(repository);
	const source = join(harness.temporaryDirectory, "offline-gem.png");
	await writeFile(source, createTestPngBytes());
	await Effect.runPromise(
		Command.runWith(EditorImportCommand, {
			version: "1.0",
		})([
			"artwork",
			project.projectId,
			"--file",
			source,
		]).pipe(Effect.provide(NodeServices.layer)),
	);
	const reopened = await harness.openRepository();
	const fresh = await Effect.runPromise(reopened.readProjectFx(project.projectId));
	expect(fresh?.revision).toBeGreaterThan(project.revision);
	expect(fresh?.resources.filter(({ title }) => title === "Offline Gem")).toHaveLength(1);
});
