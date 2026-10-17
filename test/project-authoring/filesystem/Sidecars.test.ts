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
	it("rejects stale note updates and deletes without changing the current note", async () => {
		const repository = await harness.openRepository();
		const project = await harness.createProject(repository);
		const created = await Effect.runPromise(
			repository.createNoteFx({
				itemUids: [],
				resourceUids: [],
				projectId: project.projectId,
				content: "Original note",
			}),
		);
		const updated = await Effect.runPromise(
			repository.updateNoteFx({
				itemUids: [],
				resourceUids: [],
				projectId: project.projectId,
				noteId: created.noteId,
				content: "Current note",
				expectedUpdatedAtMs: created.updatedAtMs,
			}),
		);

		await expect(
			Effect.runPromise(
				repository.updateNoteFx({
					itemUids: [],
					resourceUids: [],
					projectId: project.projectId,
					noteId: created.noteId,
					content: "Stale overwrite",
					expectedUpdatedAtMs: created.updatedAtMs,
				}),
			),
		).rejects.toThrow(`Editor note ${created.noteId} changed after it was read.`);
		await expect(
			Effect.runPromise(
				repository.deleteNoteFx({
					projectId: project.projectId,
					noteId: created.noteId,
					expectedUpdatedAtMs: created.updatedAtMs,
				}),
			),
		).rejects.toThrow(`Editor note ${created.noteId} changed after it was read.`);
		expect(await Effect.runPromise(repository.listNotesFx(project.projectId))).toEqual([
			updated,
		]);

		await Effect.runPromise(
			repository.deleteNoteFx({
				projectId: project.projectId,
				noteId: created.noteId,
				expectedUpdatedAtMs: updated.updatedAtMs,
			}),
		);
		expect(await Effect.runPromise(repository.listNotesFx(project.projectId))).toEqual([]);
	});

	it("refreshes and reopens notes whose exact IDs contain lone surrogates", async () => {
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
					["\udc00"]: {
						content: "Low surrogate",
						createdAtMs: 2,
						updatedAtMs: 2,
					},
				},
			}),
		);
		await Effect.runPromise(repository.refreshProjectFx(project.projectId));
		expect(await Effect.runPromise(repository.listNotesFx(project.projectId))).toEqual([
			expect.objectContaining({
				noteId: "\udc00",
				itemUids: [],
				resourceUids: [],
			}),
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
				noteId: "\udc00",
				itemUids: [],
				resourceUids: [],
			}),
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
