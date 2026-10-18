import { Effect } from "effect";
import { expect, it, vi } from "vitest";

import type { ProjectSchema } from "~/game-config-source/schema/ProjectSchema";
import type { RemoteFileSystem } from "~/remote-filesystem/service/RemoteFileSystem";
import { editorTestPayload } from "~test/project-authoring/support/editorTestPayload";
import {
	createRepositoryFx,
	createStorageFn,
} from "./createRemoteProjectRepositoryFx.test/storage";

const seedProjectFn = async (fileSystem: RemoteFileSystem, projectId: string) => {
	const root = `editor/projects/${projectId}/`;
	const snapshot = {
		serakki: editorTestPayload.serakki,
		revision: 1,
		version: {
			major: 1,
			minor: 0,
		},
		config: {
			...editorTestPayload.config,
			meta: {
				...editorTestPayload.config.meta,
				id: projectId,
				title: projectId,
			},
		},
		resources: editorTestPayload.resources.map(({ uid, type }) => ({
			uid,
			type,
			title: uid,
		})),
		notes: {},
	} satisfies ProjectSchema.Type;
	await Effect.runPromise(
		fileSystem.writeFx(
			`${root}project.json`,
			new TextEncoder().encode(JSON.stringify(snapshot)),
		),
	);
	await Effect.runPromise(
		fileSystem.writeFilesFx(
			editorTestPayload.resources.map(({ uid, type, bytes }) => ({
				path: `${root}${type}/${uid}.avif`,
				bytes,
			})),
		),
	);
	return root;
};

it("shares one live inventory across discovered projects and reads a new inventory on the next catalog load", async () => {
	const storage = createStorageFn();
	const alpha = await seedProjectFn(storage.fileSystem, "alpha");
	const beta = await seedProjectFn(storage.fileSystem, "beta");
	const repository = await Effect.runPromise(createRepositoryFx(storage.fileSystem));
	const lists = vi.spyOn(storage.fileSystem, "listFx");
	const reads = vi.spyOn(storage.fileSystem, "readFx");
	const batches = vi.spyOn(storage.fileSystem, "readFilesFx");
	const mediaUrls = vi.spyOn(storage.fileSystem, "urlFx");
	const catalog = await Effect.runPromise(repository.listProjectsFx);
	expect(batches.mock.calls).toEqual([
		[
			[
				`${alpha}project.json`,
				`${beta}project.json`,
			],
		],
	]);
	expect(
		catalog
			.filter((candidate) => candidate.type === "valid")
			.map(({ project }) => project.projectId),
	).toEqual([
		"alpha",
		"beta",
	]);
	expect(lists.mock.calls).toEqual([
		[
			"editor/projects/",
		],
	]);
	expect(reads.mock.calls).toEqual([
		[
			`${alpha}project.json`,
		],
		[
			`${beta}project.json`,
		],
	]);
	const hero = storage.files.get(`${alpha}image/hero.avif`);
	if (hero === undefined) throw new Error("Missing fixture media.");
	expect(
		(await Effect.runPromise(repository.readProjectFx("alpha")))?.resources.find(
			({ uid }) => uid === "hero",
		),
	).toMatchObject({
		size: hero.bytes.byteLength,
		version: `${hero.bytes.byteLength}:${hero.modifiedAtMs}:${hero.etag}`,
	});
	expect(mediaUrls).toHaveBeenCalledWith(
		`${alpha}image/hero.avif`,
		`${hero.bytes.byteLength}:${hero.modifiedAtMs}:${hero.etag}`,
	);
	expect(
		repository
			.readResourcesFn()
			.find(
				({ identity }) => identity.projectId === "alpha" && identity.resourceUid === "hero",
			)?.source,
	).toMatchObject({
		url: {
			key: JSON.stringify([
				`${alpha}image/hero.avif`,
				`${hero.bytes.byteLength}:${hero.modifiedAtMs}:${hero.etag}`,
			]),
		},
	});
	const gamma = await seedProjectFn(storage.fileSystem, "gamma");
	const next = await Effect.runPromise(repository.listProjectsFx);
	expect(
		next
			.filter((candidate) => candidate.type === "valid")
			.map(({ project }) => project.projectId),
	).toEqual([
		"alpha",
		"beta",
		"gamma",
	]);
	expect(lists.mock.calls).toEqual([
		[
			"editor/projects/",
		],
		[
			"editor/projects/",
		],
	]);
	expect(reads.mock.calls).toEqual([
		[
			`${alpha}project.json`,
		],
		[
			`${beta}project.json`,
		],
		[
			`${gamma}project.json`,
		],
	]);
	expect(batches.mock.calls).toEqual([
		[
			[
				`${alpha}project.json`,
				`${beta}project.json`,
			],
		],
		[
			[
				`${gamma}project.json`,
			],
		],
	]);
	await Effect.runPromise(repository.listProjectsFx);
	expect(batches).toHaveBeenCalledTimes(2);
});

it("isolates unreadable, missing and invalid snapshots and missing media while admitting other projects", async () => {
	const storage = createStorageFn();
	const unavailable = await seedProjectFn(storage.fileSystem, "a-unavailable");
	const missing = await seedProjectFn(storage.fileSystem, "b-missing");
	await seedProjectFn(storage.fileSystem, "c-valid");
	const invalid = await seedProjectFn(storage.fileSystem, "d-invalid-json");
	const gone = await seedProjectFn(storage.fileSystem, "e-disappeared");
	await Effect.runPromise(
		storage.fileSystem.writeFx(`${invalid}project.json`, new TextEncoder().encode("{broken")),
	);
	storage.files.delete(`${missing}image/hero.avif`);
	await Effect.runPromise(
		storage.fileSystem.writeFx(
			"editor/projects/b-missing-sibling/image/hero.avif",
			Uint8Array.of(1),
		),
	);
	const readFx = storage.fileSystem.readFx;
	vi.spyOn(storage.fileSystem, "readFx").mockImplementation((path) => {
		if (path === `${unavailable}project.json`)
			return Effect.fail(new Error("Snapshot is unavailable."));
		if (path === `${gone}project.json`) return Effect.succeed(null);
		return readFx(path);
	});
	const lists = vi.spyOn(storage.fileSystem, "listFx");
	const repository = await Effect.runPromise(createRepositoryFx(storage.fileSystem));
	const catalog = await Effect.runPromise(repository.listProjectsFx);
	expect(
		catalog
			.filter((candidate) => candidate.type === "valid")
			.map(({ project }) => project.projectId),
	).toEqual([
		"c-valid",
	]);
	expect(catalog.filter(({ type }) => type === "invalid")).toMatchObject([
		{
			root: unavailable,
			validationError: expect.stringContaining("Snapshot is unavailable."),
		},
		{
			root: missing,
			validationError: expect.stringContaining(`${missing}image/hero.avif`),
		},
		{
			root: invalid,
		},
		{
			root: gone,
		},
	]);
	expect(lists.mock.calls).toEqual([
		[
			"editor/projects/",
		],
	]);
});

it("reuses discovery metadata for direct project entry but explicitly refreshes changed media with a fresh root listing", async () => {
	const storage = createStorageFn();
	const root = await seedProjectFn(storage.fileSystem, "alpha");
	const repository = await Effect.runPromise(createRepositoryFx(storage.fileSystem));
	const lists = vi.spyOn(storage.fileSystem, "listFx");
	const opened = await Effect.runPromise(repository.readProjectFx("alpha"));
	expect(lists.mock.calls).toEqual([
		[
			"editor/projects/",
		],
	]);
	const previous = opened?.resources.find(({ uid }) => uid === "hero");
	if (previous === undefined) throw new Error("Missing fixture media.");
	await Effect.runPromise(
		storage.fileSystem.writeFx(`${root}image/hero.avif`, Uint8Array.of(1, 2, 3)),
	);
	expect(
		(await Effect.runPromise(repository.readProjectFx("alpha")))?.resources.find(
			({ uid }) => uid === "hero",
		),
	).toEqual(previous);
	const refreshed = await Effect.runPromise(repository.refreshProjectFx("alpha"));
	expect(lists.mock.calls).toEqual([
		[
			"editor/projects/",
		],
		[
			root,
		],
	]);
	expect(refreshed.resources.find(({ uid }) => uid === "hero")).toMatchObject({
		size: 3,
	});
	expect(refreshed.resources.find(({ uid }) => uid === "hero")?.version).not.toBe(
		previous.version,
	);
});
