// long-file: 428 lines; the memory core's resource lifecycle: source and pack replacement, metadata identity, deletion cleanup and guards, and recreation identity.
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

it("keeps source and pack copies on replacement, and rejects optimization from retired source publications", async () => {
	const repository = await Effect.runPromise(
		createMemoryProjectRepositoryFx({
			projects: [],
		}),
	);
	const project = await Effect.runPromise(repository.createProjectFx(creation));
	const snapshot = await Effect.runPromise(repository.readSnapshotFx(project.projectId));
	if (snapshot === null) throw new Error("Missing snapshot");
	const original = snapshot.sources.find(({ identity }) => identity.resourceUid === U.hero);
	if (original === undefined || !("resource" in original.source))
		throw new Error("Missing source");
	expect(original.pack).toEqual(original.source);
	const rename = await Effect.runPromise(
		repository.saveResourceMetadataFx({
			projectId: project.projectId,
			resourceUid: U.hero,
			expectedRevision: project.revision,
			title: "Renamed",
		}),
	);
	const optimizedBytes = new Uint8Array([
		7,
		8,
	]);
	const optimize = {
		projectId: project.projectId,
		resourceUid: U.hero,
		expectedVersion: original.identity.version,
		expectedSource: original.source,
		pack: {
			size: optimizedBytes.byteLength,
			source: {
				resource: {
					uid: U.hero,
					type: "image" as const,
					bytes: optimizedBytes,
				},
			},
		},
	};
	const optimized = await Effect.runPromise(repository.upsertResourcePackFx(optimize));
	expect(optimized.revision).toBeGreaterThan(rename.revision);
	expect(optimized.resources.find(({ uid }) => uid === U.hero)?.version).toBe(
		original.identity.version,
	);
	const prepared = repository
		.readResourcesFn()
		.find(({ identity }) => identity.resourceUid === U.hero);
	expect(prepared?.source).toEqual(original.source);
	expect(prepared?.pack).toEqual(optimize.pack.source);
	const replacement = await Effect.runPromise(
		repository.upsertResourceSourcesFx({
			projectId: project.projectId,
			expectedRevision: optimized.revision,
			resources: [
				{
					resource: {
						...optimized.resources.find(({ uid }) => uid === U.hero)!,
						size: 3,
					},
					source: {
						resource: {
							uid: U.hero,
							type: "image",
							bytes: new Uint8Array([
								9,
								10,
								11,
							]),
						},
					},
				},
			],
		}),
	);
	const current = repository
		.readResourcesFn()
		.find(({ identity }) => identity.resourceUid === U.hero);
	expect(current?.pack).toEqual(current?.source);
	await expect(Effect.runPromise(repository.upsertResourcePackFx(optimize))).rejects.toThrow(
		"changed before optimization",
	);
	const beforeRefresh = await Effect.runPromise(repository.readSnapshotFx(project.projectId));
	if (beforeRefresh === null) throw new Error("Missing current snapshot");
	const source = beforeRefresh.sources.find(
		({ identity }) => identity.resourceUid === U.hero,
	)?.source;
	await Effect.runPromise(repository.replaceProjectFx(beforeRefresh));
	await expect(
		Effect.runPromise(
			repository.upsertResourcePackFx({
				...optimize,
				expectedVersion: current!.identity.version,
				expectedSource: source,
			}),
		),
	).rejects.toThrow("changed before optimization");
	expect(await Effect.runPromise(repository.readProjectFx(project.projectId))).toEqual(
		replacement,
	);
});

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
			resourceUid: U.hero,
			title: "  Hero title  ",
		}),
	);
	expect(renamed.resources.find(({ uid }) => uid === U.hero)?.title).toBe("Hero title");
	const edited = await Effect.runPromise(
		repository.replaceResourceFx({
			projectId: project.projectId,
			expectedRevision: renamed.revision,
			resourceUid: U.hero,
			resource: {
				uid: U.hero,
				type: "image",
				title: "Replacement title",
			},
		}),
	);
	expect(edited.resources.find(({ uid }) => uid === U.hero)?.version).toBe(
		project.resources.find(({ uid }) => uid === U.hero)?.version,
	);
	expect(repository.readResourcesFn()).toEqual(before);
	const rejected = await Effect.runPromise(
		repository
			.replaceResourceFx({
				projectId: project.projectId,
				expectedRevision: edited.revision,
				resourceUid: U.hero,
				resource: {
					uid: U.hero,
					type: "image",
					title: "No native paths",
					path: "/tmp/file.avif",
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
				resourceUid: U.hero,
				resource: {
					uid: U.hero,
					type: "artwork",
					title: "Wrong kind",
				},
			}),
		),
	).rejects.toThrow("must preserve");
	expect(await Effect.runPromise(repository.readProjectFx(project.projectId))).toEqual(edited);
	await expect(
		Effect.runPromise(
			repository.deleteResourcesFx({
				projectId: project.projectId,
				expectedRevision: edited.revision,
				resourceUids: [
					U.waterArtwork,
				],
			}),
		),
	).rejects.toThrow("still referenced");
	expect(await Effect.runPromise(repository.readProjectFx(project.projectId))).toEqual(edited);
});

it("cleans supported audio assignments and resource bodies in the same resource deletion commit", async () => {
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
					uid: 2001,
					type: "music",
					bytes: new Uint8Array([
						1,
						2,
					]),
				},
				{
					uid: 2002,
					type: "sfx",
					bytes: new Uint8Array([
						3,
					]),
				},
			],
			config: {
				...creation.config,
				music: {
					defaultPlaylistUid: 2003,

					playlists: {
						[2003]: {
							title: "Start",
							tracks: [
								2001,
							],
						},

						[2004]: {
							title: "Garden",
							tracks: [
								2001,
							],
						},
						[2005]: {
							title: "Night",
							tracks: [
								2001,
							],
						},
					},
				},
				sfx: {
					events: {
						"item:placed": 2002,
					},
				},
			},
		}),
	);
	const silentMusic = await Effect.runPromise(
		repository.deleteResourcesFx({
			projectId: project.projectId,
			expectedRevision: project.revision,
			resourceUids: [
				2001,
			],
		}),
	);
	expect(silentMusic.config.music?.playlists[2003]?.tracks).toEqual([]);
	expect(silentMusic.config.music?.playlists).toEqual({
		[2003]: {
			title: "Start",
			tracks: [],
		},
		[2004]: {
			title: "Garden",
			tracks: [],
		},
		[2005]: {
			title: "Night",
			tracks: [],
		},
	});
	const silent = await Effect.runPromise(
		repository.deleteResourcesFx({
			projectId: project.projectId,
			expectedRevision: silentMusic.revision,
			resourceUids: [
				2002,
			],
		}),
	);
	expect(silent.config.sfx?.events).toEqual({});
	expect(silent.resources.map(({ uid }) => uid)).toEqual([
		U.hero,
		U.waterArtwork,
	]);
	expect(repository.readResourcesFn().map(({ identity }) => identity.resourceUid)).toEqual([
		U.hero,
		U.waterArtwork,
	]);
});

// Deletion counts optional Markdown images that Save tolerates when unresolved.
it("rejects deleting an Image used only by a current translated Item description", async () => {
	const imageUid = 2101;
	const description = "Fresh water.";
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
					uid: imageUid,
					type: "image",
					bytes: new Uint8Array([
						4,
					]),
				},
			],
			config: {
				...creation.config,
				items: {
					[U.water]: {
						...creation.config.items[U.water],
						description,
					},
				},
				translations: {
					cs: [
						{
							target: {
								type: "item",
								itemUid: U.water,
								field: "description",
							},
							value: description,
							translation: `![Mapa](image:${imageUid})`,
						},
					],
				},
			},
		}),
	);
	const resources = repository.readResourcesFn();
	await expect(
		Effect.runPromise(
			repository.deleteResourcesFx({
				projectId: project.projectId,
				expectedRevision: project.revision,
				resourceUids: [
					imageUid,
				],
			}),
		),
	).rejects.toThrow("still referenced");
	expect(await Effect.runPromise(repository.readProjectFx(project.projectId))).toEqual(project);
	expect(repository.readResourcesFn()).toEqual(resources);
});

it("gives a recreated project new content identities while old detached resource snapshots stay valid", async () => {
	const repository = await Effect.runPromise(
		createMemoryProjectRepositoryFx({
			projects: [],
		}),
	);
	const project = await Effect.runPromise(repository.createProjectFx(creation));
	const before = repository.readResourcesFn();
	const readOldSourceFn = repository.captureResourceSourcesFn(project.projectId);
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
	const oldIdentity = before[0]?.identity;
	if (oldIdentity === undefined) throw new Error("Expected old resource identity");
	const admitted = readOldSourceFn(oldIdentity);
	if (admitted === undefined || !("readResourceFn" in admitted))
		throw new Error("Expected a binary reader from the old publication");
	const detached = admitted.readResourceFn();
	detached.bytes[0] = 98;
	expect(admitted.readResourceFn()).toEqual(old.resource);
	expect(repository.captureResourceSourcesFn(project.projectId)(oldIdentity)).toBeUndefined();
	const unrelated = await Effect.runPromise(
		repository.createProjectFx({
			...creation,
			config: {
				...creation.config,
				meta: {
					...creation.config.meta,
					id: "unrelated",
				},
			},
		}),
	);
	const unrelatedIdentity = repository
		.readResourcesFn()
		.find(({ identity }) => identity.projectId === unrelated.projectId)?.identity;
	if (unrelatedIdentity === undefined) throw new Error("Expected unrelated resource identity");
	expect(
		repository.captureResourceSourcesFn(unrelated.projectId)(unrelatedIdentity),
	).toBeDefined();
	expect(
		repository.captureResourceSourcesFn(project.projectId)(unrelatedIdentity),
	).toBeUndefined();
});
