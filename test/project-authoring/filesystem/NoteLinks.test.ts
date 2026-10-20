import { serializeGameConfigFn } from "~/game-config/fn/serializeGameConfigFn";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { Effect } from "effect";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import {
	createProjectTestHarness,
	type ProjectTestHarness,
} from "./support/createProjectTestHarness";
let harness: ProjectTestHarness;
beforeEach(async () => {
	harness = await createProjectTestHarness("serakki-note-links-");
});
afterEach(async () => harness.close());

describe("repository note item relationships", () => {
	it("persists exact Note links across Item title rename, reopen and explicit unlink", async () => {
		const repository = await harness.openRepository();
		const project = await harness.createProject(repository);
		const created = await Effect.runPromise(
			repository.createNoteFx({
				projectId: project.projectId,
				content: "**Water** design",
				itemUids: [
					"water",
				],
				resourceUids: [],
			}),
		);
		await Effect.runPromise(
			repository.replaceConfigFx({
				projectId: project.projectId,
				expectedRevision: project.revision,
				config: {
					...serializeGameConfigFn(project.config),
					start: {
						...project.config.start,
						spaces: [],
					},
					templates: [],
					items: {
						water: {
							...project.config.itemById.get("water")!,
							title: "Renamed",
						},
					},
				},
			}),
		);
		await harness.closeRepository(repository);
		const reopened = await harness.openRepository();
		expect(await Effect.runPromise(reopened.listNotesFx(project.projectId))).toEqual([
			created,
		]);
		await Effect.runPromise(
			reopened.updateNoteFx({
				...created,
				expectedUpdatedAtMs: created.updatedAtMs,
				itemUids: [],
			}),
		);
		const root = await Effect.runPromise(reopened.readProjectRootFx(project.projectId));
		await Effect.runPromise(reopened.awaitIdleFx);
		expect(
			JSON.parse(await readFile(join(root!, "project.json"), "utf8")).notes[created.noteId],
		).toMatchObject({
			content: created.content,
			itemUids: [],
		});
	});
});
