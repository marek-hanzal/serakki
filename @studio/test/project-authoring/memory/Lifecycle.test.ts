import { Effect } from "effect";
import { expect, it } from "vitest";

import { createMemoryProjectRepositoryFx } from "~studio/project-authoring/fx/createMemoryProjectRepositoryFx";
import { serializeGameConfigFn } from "~/game-config/fn/serializeGameConfigFn";
import {
	studioTestPayload,
	StudioTestUids,
} from "~test/project-authoring/support/studioTestPayload";

const creation = {
	version: {
		major: 1,
		minor: 0,
	},
	config: studioTestPayload.config,
	resources: studioTestPayload.resources,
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
				StudioTestUids.water,
			],
			resourceUids: [
				StudioTestUids.hero,
			],
		}),
	);
	// The Note has reserved a project UID; rejection must preserve this accepted snapshot.
	const beforeRename = await Effect.runPromise(repository.readProjectFx(project.projectId));
	if (beforeRename === null) throw new Error("The Note's Project must remain open.");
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
	expect(await Effect.runPromise(repository.readProjectFx(project.projectId))).toEqual(
		beforeRename,
	);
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
			.sort((left, right) => left - right),
	).toEqual([
		StudioTestUids.hero,
		StudioTestUids.waterArtwork,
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
