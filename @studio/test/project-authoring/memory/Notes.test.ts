import { Effect } from "effect";
import { expect, it } from "vitest";

import { createMemoryProjectRepositoryFx } from "~studio/project-authoring/fx/createMemoryProjectRepositoryFx";
import {
	studioTestPayload,
	StudioTestUids as U,
} from "~test/project-authoring/support/studioTestPayload";

const creation = {
	version: {
		major: 1,
		minor: 0,
	},
	config: studioTestPayload.config,
	resources: studioTestPayload.resources,
};

it("keeps Notes independently fresh and detached, rejects stale update/delete and missing links, and leaves project revision intact", async () => {
	const repository = await Effect.runPromise(
		createMemoryProjectRepositoryFx({
			projects: [],
		}),
	);
	const project = await Effect.runPromise(repository.createProjectFx(creation));
	const note = await Effect.runPromise(
		repository.createNoteFx({
			projectId: project.projectId,
			content: "Working note",
			itemUids: [
				U.water,
			],
			resourceUids: [
				U.hero,
			],
		}),
	);
	const saved = await Effect.runPromise(
		repository.updateNoteFx({
			...note,
			expectedUpdatedAtMs: note.updatedAtMs,
			content: "Updated",
		}),
	);
	expect(saved.createdAtMs).toBe(note.createdAtMs);
	expect(saved.updatedAtMs).toBeGreaterThan(note.updatedAtMs);
	saved.resourceUids.length = 0;
	const stale = await Effect.runPromise(
		repository
			.updateNoteFx({
				...note,
				expectedUpdatedAtMs: note.updatedAtMs,
				content: "Stale",
			})
			.pipe(Effect.result),
	);
	if (stale._tag !== "Failure") throw new Error("Expected stale Note rejection");
	expect(stale.failure.reason).toBe("revision-conflict");
	await expect(
		Effect.runPromise(
			repository.deleteNoteFx({
				...note,
				expectedUpdatedAtMs: note.updatedAtMs,
			}),
		),
	).rejects.toThrow("changed after it was read");
	await expect(
		Effect.runPromise(
			repository.createNoteFx({
				projectId: project.projectId,
				content: "Bad item",
				itemUids: [
					999991,
				],
				resourceUids: [],
			}),
		),
	).rejects.toThrow("Linked item UIDs do not exist");
	await expect(
		Effect.runPromise(
			repository.updateNoteFx({
				...saved,
				expectedUpdatedAtMs: saved.updatedAtMs,
				resourceUids: [
					999991,
				],
			}),
		),
	).rejects.toThrow("Linked resource IDs do not exist");
	const notes = await Effect.runPromise(repository.listNotesFx(project.projectId));
	expect(notes).toEqual([
		{
			...saved,
			resourceUids: [
				U.hero,
			],
		},
	]);
	expect(await Effect.runPromise(repository.readProjectFx(project.projectId))).toEqual(project);
	await Effect.runPromise(
		repository.deleteNoteFx({
			...saved,
			expectedUpdatedAtMs: saved.updatedAtMs,
		}),
	);
	expect(await Effect.runPromise(repository.listNotesFx(project.projectId))).toEqual([]);
});
