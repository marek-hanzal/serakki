import * as NodeServices from "@effect/platform-node/NodeServices";
import { Effect } from "effect";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { ProjectSchema } from "~/game-config-source/schema/ProjectSchema";
import { serializeGameConfigFn } from "~/game-config/fn/serializeGameConfigFn";
import { readProjectFilesFx } from "~/project-authoring/fx/readProjectFilesFx";
import type { RemoteFileSystem } from "~/remote-filesystem/service/RemoteFileSystem";
import { studioTestPayload } from "~test/project-authoring/support/studioTestPayload";
import {
	createRepositoryFx,
	createStorageFn,
	downloadFn,
} from "./createRemoteProjectRepositoryFx.test/storage";

const createFixtureFn = async () => {
	const storage = createStorageFn();
	const repository = await Effect.runPromise(createRepositoryFx(storage.fileSystem));
	const project = await Effect.runPromise(
		repository.createProjectFx({
			version: {
				major: 1,
				minor: 0,
			},
			config: studioTestPayload.config,
			resources: studioTestPayload.resources,
		}),
	);
	const item = project.config.itemById.get("water");
	if (item === undefined) throw new Error("Missing item fixture.");
	return {
		storage,
		repository,
		project,
		item,
	};
};
const readSnapshotFn = (bytes: Uint8Array | undefined) =>
	ProjectSchema.parse(JSON.parse(new TextDecoder().decode(bytes)));

describe("document-owned remote project snapshots", () => {
	it("publishes memory edits immediately, coalesces them to one JSON and never reads storage while editing", async () => {
		const { storage, repository, project, item } = await createFixtureFn();
		await Effect.runPromise(repository.awaitIdleFx);
		const reads = vi.spyOn(storage.fileSystem, "readFx");
		const batches = vi.spyOn(storage.fileSystem, "readFilesFx");
		const lists = vi.spyOn(storage.fileSystem, "listFx");
		const writes = vi.spyOn(storage.fileSystem, "writeFx");
		const first = await Effect.runPromise(
			repository.upsertItemFx({
				projectId: project.projectId,
				expectedRevision: project.revision,
				item: {
					...item,
					title: "First",
				},
			}),
		);
		const second = await Effect.runPromise(
			repository.upsertItemFx({
				projectId: project.projectId,
				expectedRevision: first.revision,
				item: {
					...item,
					title: "Last",
				},
			}),
		);
		const note = await Effect.runPromise(
			repository.createNoteFx({
				projectId: project.projectId,
				content: "Keep Notes",
				itemUids: [
					item.uid,
				],
				resourceUids: [
					"hero",
				],
			}),
		);
		expect(
			(await Effect.runPromise(repository.readProjectFx(project.projectId)))?.revision,
		).toBe(second.revision);
		expect(await Effect.runPromise(repository.listNotesFx(project.projectId))).toEqual([
			note,
		]);
		expect(writes).not.toHaveBeenCalled();
		await Effect.runPromise(repository.awaitIdleFx);
		expect(writes).toHaveBeenCalledTimes(1);
		const [path] = writes.mock.calls[0] ?? [];
		expect(path?.endsWith("/project.json")).toBe(true);
		const snapshot = readSnapshotFn(storage.files.get(path ?? "")?.bytes);
		expect(snapshot.config.items.water?.title).toBe("Last");
		expect(snapshot.notes[note.noteId]?.content).toBe("Keep Notes");
		expect(reads).not.toHaveBeenCalled();
		expect(batches).not.toHaveBeenCalled();
		expect(lists).not.toHaveBeenCalled();
	});
	it("reopens distinct source and pack bodies on cloud and desktop with the complete snapshot", async () => {
		const { storage, repository, project } = await createFixtureFn();
		const hero = project.resources.find(({ uid }) => uid === "hero");
		const sourceBytes = studioTestPayload.resources[0]?.bytes;
		const packBytes = studioTestPayload.resources[1]?.bytes;
		if (hero === undefined || sourceBytes === undefined || packBytes === undefined)
			throw new Error("Missing visual fixture.");
		await Effect.runPromise(
			repository.upsertResourcePackFx({
				projectId: project.projectId,
				resourceUid: hero.uid,
				expectedVersion: hero.version,
				pack: {
					size: packBytes.length,
					source: {
						resource: {
							uid: hero.uid,
							type: hero.type,
							bytes: packBytes,
						},
					},
				},
			}),
		);
		const note = await Effect.runPromise(
			repository.createNoteFx({
				projectId: project.projectId,
				content: "Portable",
				itemUids: [
					"water",
				],
				resourceUids: [],
			}),
		);
		await Effect.runPromise(repository.awaitIdleFx);
		const marker = [
			...storage.files.keys(),
		].find((path) => path.endsWith("/project.json"));
		if (marker === undefined) throw new Error("Missing snapshot.");
		const prefix = marker.slice(0, -"project.json".length);
		expect(storage.files.get(`${prefix}image/hero.avif`)?.bytes).toEqual(sourceBytes);
		expect(storage.files.get(`${prefix}image/hero.pack.avif`)?.bytes).toEqual(packBytes);
		const downloadingFileSystem: RemoteFileSystem = {
			...storage.fileSystem,
			downloadUrlFx: (path, version, etag) =>
				Effect.succeed({
					key: JSON.stringify([
						path,
						version,
						"download",
					]),
					etag,
					useFx: (consumeFx) => consumeFx(`https://downloads.example.test/${path}`),
				}),
		};
		const reopened = await Effect.runPromise(createRepositoryFx(downloadingFileSystem));
		const cloud = await Effect.runPromise(reopened.readProjectFx(project.projectId));
		expect(
			reopened.readResourcesFn().find(({ identity }) => identity.resourceUid === hero.uid),
		).toMatchObject({
			source: {
				download: {
					etag: storage.files.get(`${prefix}image/hero.avif`)?.etag,
				},
			},
			pack: {
				download: {
					etag: storage.files.get(`${prefix}image/hero.pack.avif`)?.etag,
				},
			},
		});
		expect(cloud?.resources.find(({ uid }) => uid === hero.uid)).toMatchObject({
			size: sourceBytes.length,
			pack: {
				size: packBytes.length,
			},
		});
		const root = await mkdtemp(join(tmpdir(), "serakki-snapshot-"));
		try {
			await downloadFn(storage.fileSystem, marker.slice(0, -"project.json".length), root);
			const desktop = await Effect.runPromise(
				readProjectFilesFx(root).pipe(Effect.provide(NodeServices.layer)),
			);
			expect(desktop.resources).toHaveLength(project.resources.length);
			expect(desktop.resources.find(({ uid }) => uid === hero.uid)).toMatchObject({
				size: sourceBytes.length,
				pack: {
					size: packBytes.length,
				},
			});
			expect(desktop.notes.find(({ noteId }) => noteId === note.noteId)?.content).toBe(
				"Portable",
			);
		} finally {
			await rm(root, {
				recursive: true,
				force: true,
			});
		}
	});
	it("only explicit Refresh replaces accepted memory, including same-revision external edits", async () => {
		const { storage, repository, project } = await createFixtureFn();
		await Effect.runPromise(repository.awaitIdleFx);
		const marker = [
			...storage.files.keys(),
		].find((path) => path.endsWith("/project.json"));
		if (marker === undefined) throw new Error("Missing snapshot.");
		const source = readSnapshotFn(storage.files.get(marker)?.bytes);
		source.config.meta.title = "External";
		await Effect.runPromise(
			storage.fileSystem.writeFx(marker, new TextEncoder().encode(JSON.stringify(source))),
		);
		expect((await Effect.runPromise(repository.readProjectFx(project.projectId)))?.title).toBe(
			project.title,
		);
		expect(
			(await Effect.runPromise(repository.refreshProjectFx(project.projectId))).title,
		).toBe("External");
	});
	it("retains accepted project and media identities when Refresh rejects an invalid Item identity", async () => {
		const { storage, repository, project } = await createFixtureFn();
		await Effect.runPromise(repository.awaitIdleFx);
		const marker = [
			...storage.files.keys(),
		].find((path) => path.endsWith("/project.json"));
		if (marker === undefined) throw new Error("Missing snapshot fixture.");
		const source = readSnapshotFn(storage.files.get(marker)?.bytes);
		const item = source.config.items.water;
		if (item === undefined) throw new Error("Missing Item fixture.");
		item.uid = "different";
		await Effect.runPromise(
			storage.fileSystem.writeFx(marker, new TextEncoder().encode(JSON.stringify(source))),
		);
		const sources = repository.readResourcesFn();
		await expect(
			Effect.runPromise(repository.refreshProjectFx(project.projectId)),
		).rejects.toMatchObject({
			_tag: "StudioProjectRepositoryError",
		});
		expect(await Effect.runPromise(repository.readProjectFx(project.projectId))).toEqual(
			project,
		);
		expect(repository.readResourcesFn()).toEqual(sources);
	});

	it("renames identity within its root and drains before deleting without resurrecting the project", async () => {
		const { storage, repository, project } = await createFixtureFn();
		const commit = await Effect.runPromise(
			repository.replaceConfigFx({
				projectId: project.projectId,
				expectedRevision: project.revision,
				config: {
					...serializeGameConfigFn(project.config),
					meta: {
						...project.config.meta,
						id: "renamed",
					},
				},
			}),
		);
		expect(await Effect.runPromise(repository.readProjectFx(project.projectId))).toBeNull();
		expect((await Effect.runPromise(repository.readProjectFx("renamed")))?.revision).toBe(
			commit.revision,
		);
		await Effect.runPromise(repository.deleteProjectFx("renamed"));
		expect(storage.files.size).toBe(0);
		await Effect.runPromise(repository.awaitIdleFx);
		expect(storage.files.size).toBe(0);
	});
});
