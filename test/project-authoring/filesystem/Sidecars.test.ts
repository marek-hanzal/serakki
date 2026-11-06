import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { Effect } from "effect";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import {
	createProjectTestHarness,
	type ProjectTestHarness,
} from "./support/createProjectTestHarness";

let harness: ProjectTestHarness;

beforeEach(async () => {
	harness = await createProjectTestHarness("serakki-fs-sidecars-");
});

afterEach(async () => harness.close());

describe("filesystem Studio embedded Notes", () => {
	it("keeps external Note edits hidden until Refresh without changing authoring revision", async () => {
		const repository = await harness.openRepository();
		const project = await harness.createProject(repository);
		const root = await Effect.runPromise(repository.readProjectRootFx(project.projectId));
		if (root === null) throw new Error("Expected the managed project root.");
		const note = await Effect.runPromise(
			repository.createNoteFx({
				itemUids: [],
				resourceUids: [],
				projectId: project.projectId,
				content: "Studio-owned note",
			}),
		);
		await Effect.runPromise(repository.awaitIdleFx);
		const notePath = join(root, "project.json");
		const source = JSON.parse(await readFile(notePath, "utf8"));
		const noteFile = source.notes[note.noteId];
		await writeFile(
			notePath,
			JSON.stringify({
				...source,
				notes: {
					...source.notes,
					[note.noteId]: {
						...noteFile,
						content: "Changed on disk",
						updatedAtMs: noteFile.updatedAtMs + 1,
					},
				},
			}),
		);
		expect(
			(await Effect.runPromise(repository.listNotesFx(project.projectId)))[0]?.content,
		).toBe("Studio-owned note");
		const { project: refreshed } = await Effect.runPromise(
			repository.refreshProjectFx(project.projectId),
		);
		expect(refreshed.revision).toBe(project.revision);
		expect(
			(await Effect.runPromise(repository.listNotesFx(project.projectId)))[0]?.content,
		).toBe("Changed on disk");
	});
});
