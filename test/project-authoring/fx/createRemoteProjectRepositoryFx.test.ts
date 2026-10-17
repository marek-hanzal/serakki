import * as NodeServices from "@effect/platform-node/NodeServices";
import { Effect } from "effect";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { ProjectSchema } from "~/game-config-source/schema/ProjectSchema";
import { serializeGameConfigFn } from "~/game-config/fn/serializeGameConfigFn";
import { readProjectFilesFx } from "~/project-authoring/filesystem/fx/readProjectFilesFx";
import { editorTestPayload } from "~test/project-authoring/support/editorTestPayload";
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
			config: editorTestPayload.config,
			resources: editorTestPayload.resources,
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
	it("keeps a failed persistence pending while accepting newer memory edits, then persists the latest snapshot", async () => {
		const { storage, repository, project, item } = await createFixtureFn();
		await Effect.runPromise(repository.awaitIdleFx);
		const marker = [
			...storage.files.keys(),
		].find((path) => path.endsWith("/project.json"));
		if (marker === undefined) throw new Error("Missing snapshot.");
		storage.rejected.add(marker);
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
		await expect(Effect.runPromise(repository.awaitIdleFx)).rejects.toMatchObject({
			operation: "await-idle",
		});
		expect(
			await Effect.runPromise(repository.readPersistenceStatusFx(project.projectId)),
		).toMatchObject({
			pending: true,
			error: expect.any(String),
		});
		const latest = await Effect.runPromise(
			repository.upsertItemFx({
				projectId: project.projectId,
				expectedRevision: first.revision,
				item: {
					...item,
					title: "Latest",
				},
			}),
		);
		storage.rejected.clear();
		await Effect.runPromise(repository.awaitIdleFx);
		expect(readSnapshotFn(storage.files.get(marker)?.bytes).revision).toBe(latest.revision);
		expect(
			await Effect.runPromise(repository.readPersistenceStatusFx(project.projectId)),
		).toEqual({
			pending: false,
		});
	});
	it("opens the same single snapshot on desktop with Notes and unchanged source media", async () => {
		const { storage, repository, project } = await createFixtureFn();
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
		const root = await mkdtemp(join(tmpdir(), "serakki-snapshot-"));
		try {
			await downloadFn(storage.fileSystem, marker.slice(0, -"project.json".length), root);
			const desktop = await Effect.runPromise(
				readProjectFilesFx(root).pipe(Effect.provide(NodeServices.layer)),
			);
			expect(desktop.config.items.water?.title).toBe("Water");
			expect(desktop.resources).toHaveLength(project.resources.length);
			expect(
				readSnapshotFn(storage.files.get(marker)?.bytes).notes[note.noteId]?.content,
			).toBe("Portable");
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
			_tag: "EditorProjectRepositoryError",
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
	it("admits new documents from persisted JSON and rejects stale revisions before scheduling writes", async () => {
		const { storage, repository, project, item } = await createFixtureFn();
		await Effect.runPromise(repository.awaitIdleFx);
		const fresh = await Effect.runPromise(createRepositoryFx(storage.fileSystem));
		expect(
			(await Effect.runPromise(fresh.readProjectFx(project.projectId)))?.config.itemById.get(
				item.uid,
			)?.title,
		).toBe(item.title);
		await expect(
			Effect.runPromise(
				fresh.upsertItemFx({
					projectId: project.projectId,
					expectedRevision: project.revision - 1,
					item,
				}),
			),
		).rejects.toMatchObject({
			reason: "revision-conflict",
		});
		expect(await Effect.runPromise(fresh.readPersistenceStatusFx(project.projectId))).toEqual({
			pending: false,
		});
	});
});
