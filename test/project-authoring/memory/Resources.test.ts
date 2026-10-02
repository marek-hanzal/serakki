import { Effect } from "effect";
import { expect, it } from "vitest";

import { createMemoryProjectRepositoryFx } from "~/project-authoring/memory/fx/createMemoryProjectRepositoryFx";
import { editorTestPayload } from "~test/project-authoring/support/editorTestPayload";
import { requireConfigItem } from "~test/game-config/support/requireConfigItem";

const creation = {
	version: {
		major: 1,
		minor: 0,
	},
	config: editorTestPayload.config,
	resources: editorTestPayload.resources,
};

it("preserves resource content identity across both metadata write paths and typed-fails native file replacement without publication", async () => {
	const repository = await Effect.runPromise(
		createMemoryProjectRepositoryFx({
			projects: [],
		}),
	);
	const project = await Effect.runPromise(repository.createProjectFx(creation));
	const before = repository.readResourcesFn();
	const renamed = await Effect.runPromise(
		repository.saveResourceMetadataFx({
			projectId: project.projectId,
			expectedRevision: project.revision,
			resourceUid: "hero",
			title: "  Hero title  ",
		}),
	);
	expect(renamed.resources.find(({ uid }) => uid === "hero")?.title).toBe("Hero title");
	const edited = await Effect.runPromise(
		repository.replaceResourceFx({
			projectId: project.projectId,
			expectedRevision: renamed.revision,
			resourceUid: "hero",
			resource: {
				uid: "hero",
				type: "image",
				title: "Replacement title",
			},
		}),
	);
	expect(edited.resources.find(({ uid }) => uid === "hero")?.version).toBe(
		project.resources.find(({ uid }) => uid === "hero")?.version,
	);
	expect(repository.readResourcesFn()).toEqual(before);
	const rejected = await Effect.runPromise(
		repository
			.replaceResourceFx({
				projectId: project.projectId,
				expectedRevision: edited.revision,
				resourceUid: "hero",
				resource: {
					uid: "hero",
					type: "image",
					title: "No native paths",
					path: "/tmp/file.webp",
					size: 1,
				},
			})
			.pipe(Effect.result),
	);
	if (rejected._tag !== "Failure") throw new Error("Expected unavailable native path rejection");
	expect(rejected.failure.operation).toBe("replace-resource");
	await expect(
		Effect.runPromise(
			repository.replaceResourceFx({
				projectId: project.projectId,
				expectedRevision: edited.revision,
				resourceUid: "hero",
				resource: {
					uid: "hero",
					type: "artwork",
					title: "Wrong kind",
				},
			}),
		),
	).rejects.toThrow("must preserve");
	expect(await Effect.runPromise(repository.readProjectFx(project.projectId))).toEqual(edited);
	await expect(
		Effect.runPromise(
			repository.deleteResourceFx({
				projectId: project.projectId,
				expectedRevision: edited.revision,
				resourceUid: "hero",
			}),
		),
	).rejects.toThrow("still referenced");
	expect(await Effect.runPromise(repository.readProjectFx(project.projectId))).toEqual(edited);
});

it("cleans supported audio assignments, resource bodies and Note links in the same resource deletion commit", async () => {
	const repository = await Effect.runPromise(
		createMemoryProjectRepositoryFx({
			projects: [],
		}),
	);
	const project = await Effect.runPromise(
		repository.createProjectFx({
			...creation,
			resources: [
				...creation.resources,
				{
					uid: "music",
					type: "music",
					bytes: new Uint8Array([
						1,
						2,
					]),
				},
				{
					uid: "sfx",
					type: "sfx",
					bytes: new Uint8Array([
						3,
					]),
				},
			],
			config: {
				...creation.config,
				music: {
					playlist: [
						"music",
					],
				},
				sfx: {
					events: {
						"item:placed": "sfx",
					},
				},
				items: {
					...creation.config.items,
					water: {
						...creation.config.items.water!,
						music: "music",
					},
				},
			},
		}),
	);
	const note = await Effect.runPromise(
		repository.createNoteFx({
			projectId: project.projectId,
			content: "Sound direction",
			itemUids: [],
			resourceUids: [
				"hero",
				"music",
				"sfx",
			],
		}),
	);
	const silentMusic = await Effect.runPromise(
		repository.deleteResourceFx({
			projectId: project.projectId,
			expectedRevision: project.revision,
			resourceUid: "music",
		}),
	);
	expect(silentMusic.config.music?.playlist).toEqual([]);
	expect(requireConfigItem(silentMusic.config, "water").music).toBeUndefined();
	const silent = await Effect.runPromise(
		repository.deleteResourceFx({
			projectId: project.projectId,
			expectedRevision: silentMusic.revision,
			resourceUid: "sfx",
		}),
	);
	expect(silent.config.sfx?.events).toEqual({});
	expect(silent.resources.map(({ uid }) => uid)).toEqual([
		"hero",
		"item-water",
	]);
	expect(repository.readResourcesFn().map(({ identity }) => identity.resourceUid)).toEqual([
		"hero",
		"item-water",
	]);
	const reconciled = (await Effect.runPromise(repository.listNotesFx(project.projectId)))[0];
	expect(reconciled?.resourceUids).toEqual([
		"hero",
	]);
	expect(reconciled?.updatedAtMs).toBeGreaterThan(note.updatedAtMs);
});

it("gives a recreated project new content identities while old detached resource snapshots stay valid", async () => {
	const repository = await Effect.runPromise(
		createMemoryProjectRepositoryFx({
			projects: [],
		}),
	);
	const project = await Effect.runPromise(repository.createProjectFx(creation));
	const before = repository.readResourcesFn();
	await Effect.runPromise(repository.deleteProjectFx(project.projectId));
	const replacementResources = structuredClone(creation.resources);
	replacementResources[0]!.bytes[0] = 99;
	const recreated = await Effect.runPromise(
		repository.createProjectFx({
			...creation,
			resources: replacementResources,
		}),
	);
	expect(recreated.resources[0]?.version).not.toBe(project.resources[0]?.version);
	const old = before[0]?.source;
	if (old === undefined || !("resource" in old)) throw new Error("Expected old resource bytes");
	expect(old.resource.bytes[0]).toBe(creation.resources[0]?.bytes[0]);
	const current = repository.readResourcesFn()[0]?.source;
	if (current === undefined || !("resource" in current))
		throw new Error("Expected new resource bytes");
	expect(current.resource.bytes[0]).toBe(99);
});

it("blocks deletion of Artwork used only as a project icon until the assignment is cleared", async () => {
	const repository = await Effect.runPromise(
		createMemoryProjectRepositoryFx({
			projects: [],
		}),
	);
	const project = await Effect.runPromise(
		repository.createProjectFx({
			...creation,
			config: {
				...creation.config,
				resources: {
					...creation.config.resources,
					icon: "preview-art",
				},
			},
			resources: [
				...creation.resources,
				{
					...creation.resources[1]!,
					uid: "preview-art",
				},
			],
		}),
	);
	await expect(
		Effect.runPromise(
			repository.deleteResourceFx({
				projectId: project.projectId,
				expectedRevision: project.revision,
				resourceUid: "preview-art",
			}),
		),
	).rejects.toThrow("still referenced");
	expect(await Effect.runPromise(repository.readProjectFx(project.projectId))).toEqual(project);
	const cleared = await Effect.runPromise(
		repository.replaceConfigFx({
			projectId: project.projectId,
			expectedRevision: project.revision,
			config: {
				...creation.config,
				resources: {
					...creation.config.resources,
				},
			},
		}),
	);
	const deleted = await Effect.runPromise(
		repository.deleteResourceFx({
			projectId: project.projectId,
			expectedRevision: cleared.revision,
			resourceUid: "preview-art",
		}),
	);
	expect(deleted.resources.some(({ uid }) => uid === "preview-art")).toBe(false);
});
