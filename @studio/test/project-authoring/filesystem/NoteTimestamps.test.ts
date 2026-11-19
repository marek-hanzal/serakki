import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { Effect } from "effect";
import { afterEach, beforeEach, expect, it } from "vitest";

import { ProjectRepositoryError } from "~studio/project-authoring/error/ProjectRepositoryError";
import {
	createProjectTestHarness,
	type ProjectTestHarness,
} from "./support/createProjectTestHarness";

const dateMaxMs = 8_640_000_000_000_000;
let harness: ProjectTestHarness;

beforeEach(async () => {
	harness = await createProjectTestHarness("serakki-note-timestamps-");
});
afterEach(async () => harness.close());

it("rejects persisted invalid Note dates on Refresh and reopening without replacing accepted Notes", async () => {
	const repository = await harness.openRepository();
	const project = await harness.createProject(repository);
	const accepted = await Effect.runPromise(
		repository.createNoteFx({
			projectId: project.projectId,
			content: "Accepted Note",
			itemUids: [],
			resourceUids: [],
		}),
	);
	await Effect.runPromise(repository.awaitIdleFx);
	const root = await Effect.runPromise(repository.readProjectRootFx(project.projectId));
	if (root === null) throw new Error("Missing project root");
	const target = join(root, "project.json");
	const source = JSON.parse(await readFile(target, "utf8"));
	await writeFile(
		target,
		JSON.stringify({
			...source,
			notes: {
				note: {
					content: "Portable Note",
					createdAtMs: dateMaxMs + 1,
					updatedAtMs: dateMaxMs + 1,
				},
			},
		}),
	);
	const refresh = await Effect.runPromise(
		repository.refreshProjectFx(project.projectId).pipe(Effect.result),
	);
	if (refresh._tag !== "Failure") throw new Error("Expected Note admission failure");
	expect(refresh.failure).toBeInstanceOf(ProjectRepositoryError);
	expect(await Effect.runPromise(repository.listNotesFx(project.projectId))).toEqual([
		accepted,
	]);
	await harness.closeRepository(repository);
	const reopened = await harness.openRepository();
	expect(await Effect.runPromise(reopened.listProjectsFx)).toEqual([
		expect.objectContaining({
			type: "invalid",
			validationError: expect.stringContaining(target),
		}),
	]);
});
