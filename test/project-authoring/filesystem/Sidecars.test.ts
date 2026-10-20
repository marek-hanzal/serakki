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

describe("filesystem Editor embedded Notes", () => {
	it("refreshes and reopens a Note with an exact lone-surrogate ID", async () => {
		const repository = await harness.openRepository();
		const project = await harness.createProject(repository);
		const root = await Effect.runPromise(repository.readProjectRootFx(project.projectId));
		if (root === null) throw new Error("Expected the managed project root.");
		const target = join(root, "project.json");
		const source = JSON.parse(await readFile(target, "utf8"));
		await writeFile(
			target,
			JSON.stringify({
				...source,
				notes: {
					["\ud800"]: {
						content: "High surrogate",
						createdAtMs: 1,
						updatedAtMs: 1,
					},
				},
			}),
		);
		await Effect.runPromise(repository.refreshProjectFx(project.projectId));
		expect(await Effect.runPromise(repository.listNotesFx(project.projectId))).toEqual([
			expect.objectContaining({
				noteId: "\ud800",
				itemUids: [],
				resourceUids: [],
			}),
		]);

		await harness.closeRepository(repository);
		const reopened = await harness.openRepository();
		expect(await Effect.runPromise(reopened.listNotesFx(project.projectId))).toEqual([
			expect.objectContaining({
				noteId: "\ud800",
				itemUids: [],
				resourceUids: [],
			}),
		]);
	});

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
				content: "Editor-owned note",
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
		).toBe("Editor-owned note");
		const refreshed = await Effect.runPromise(repository.refreshProjectFx(project.projectId));
		expect(refreshed.revision).toBe(project.revision);
		expect(
			(await Effect.runPromise(repository.listNotesFx(project.projectId)))[0]?.content,
		).toBe("Changed on disk");
	});
});
