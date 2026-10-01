import { Effect } from "effect";
import { expect, it } from "vitest";

import { createMemoryProjectRepositoryFx } from "~/project-authoring/memory/fx/createMemoryProjectRepositoryFx";
import { serializeGameConfigFn } from "~/game-config/fn/serializeGameConfigFn";
import { editorTestPayload } from "~test/project-authoring/support/editorTestPayload";

const creation = {
	version: {
		major: 1,
		minor: 0,
	},
	config: editorTestPayload.config,
	resources: editorTestPayload.resources,
};

it("renames project identity, notes and resource admission together while rejecting occupied identities without publication", async () => {
	const repository = await Effect.runPromise(
		createMemoryProjectRepositoryFx({
			projects: [],
		}),
	);
	const project = await Effect.runPromise(repository.createProjectFx(creation));
	await Effect.runPromise(
		repository.createProjectFx({
			...creation,
			config: {
				...creation.config,
				meta: {
					...creation.config.meta,
					id: "occupied",
				},
			},
		}),
	);
	const note = await Effect.runPromise(
		repository.createNoteFx({
			projectId: project.projectId,
			content: "Same world",
			itemUids: [
				"water",
			],
			resourceUids: [
				"hero",
			],
		}),
	);
	const snapshot = repository.readResourcesFn();
	await expect(
		Effect.runPromise(
			repository.replaceConfigFx({
				projectId: project.projectId,
				expectedRevision: project.revision,
				config: {
					...serializeGameConfigFn(project.config),
					meta: {
						...project.config.meta,
						id: "occupied",
					},
				},
			}),
		),
	).rejects.toThrow("already open");
	expect(await Effect.runPromise(repository.readProjectFx(project.projectId))).toEqual(project);
	const renamed = await Effect.runPromise(
		repository.replaceConfigFx({
			projectId: project.projectId,
			expectedRevision: project.revision,
			config: {
				...serializeGameConfigFn(project.config),
				meta: {
					...project.config.meta,
					id: "renamed",
					title: "Renamed world",
				},
			},
		}),
	);
	expect(renamed.previousRevision).toBe(project.revision);
	expect(await Effect.runPromise(repository.readProjectFx(project.projectId))).toBeNull();
	expect(await Effect.runPromise(repository.listNotesFx("renamed"))).toEqual([
		{
			...note,
			projectId: "renamed",
		},
	]);
	expect(
		repository
			.readResourcesFn()
			.filter(({ identity }) => identity.projectId === "renamed")
			.map(({ identity }) => identity.resourceUid)
			.sort(),
	).toEqual([
		"hero",
		"item-water",
	]);
	expect(
		snapshot.filter(({ identity }) => identity.projectId === project.projectId),
	).toHaveLength(2);
	await Effect.runPromise(repository.deleteProjectFx("renamed"));
	expect(await Effect.runPromise(repository.readProjectFx("renamed"))).toBeNull();
	expect(
		repository.readResourcesFn().some(({ identity }) => identity.projectId === "renamed"),
	).toBe(false);
	await expect(Effect.runPromise(repository.deleteProjectFx("renamed"))).rejects.toThrow(
		"does not exist",
	);
});
