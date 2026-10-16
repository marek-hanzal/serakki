import * as NodeServices from "@effect/platform-node/NodeServices";
import { Effect } from "effect";
import { mkdtemp, readFile, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { serializeGameConfigFn } from "~/game-config/fn/serializeGameConfigFn";
import { createProjectPathsFx } from "~/project-authoring/filesystem/createProjectPathsFx";
import { readProjectFilesFx } from "~/project-authoring/filesystem/fx/readProjectFilesFx";
import { readProjectNotesFx } from "~/project-authoring/filesystem/fx/readProjectNotesFx";
import { writeProjectFilesFx } from "~/project-authoring/filesystem/fx/writeProjectFilesFx";
import { createFreshProjectFx } from "~/project-authoring/fx/createFreshProjectFx";
import { ProjectRepository } from "~/project-authoring/service/ProjectRepository";
import { createAlternateTestAvifBytes } from "~test/game-directory-support/fn/createTestAvifBytes";
import { editorTestPayload } from "~test/project-authoring/support/editorTestPayload";
import {
	createRepositoryFx,
	createStorageFn,
	downloadFn,
	seedInvalidProjectsFn,
	uploadFn,
} from "./createRemoteProjectRepositoryFx.test/storage";

const creation = {
	version: {
		major: 1,
		minor: 0,
	},
	config: editorTestPayload.config,
	resources: editorTestPayload.resources,
};

describe("portable remote project repository", () => {
	it("opens a downloaded fresh cloud project without an items directory on desktop", async () => {
		const root = await mkdtemp(join(tmpdir(), "serakki-empty-remote-project-"));
		const storage = createStorageFn();
		try {
			const repository = await Effect.runPromise(createRepositoryFx(storage.fileSystem));
			const project = await Effect.runPromise(
				createFreshProjectFx("empty-cloud-project").pipe(
					Effect.provideService(ProjectRepository, repository),
				),
			);
			const marker = [
				...storage.files.keys(),
			].find((path) => path.endsWith("/project.json"));
			if (marker === undefined) throw new Error("Missing remote project marker.");
			await downloadFn(storage.fileSystem, marker.slice(0, -"project.json".length), root);
			expect(await readdir(root)).not.toContain("items");
			const desktop = await Effect.runPromise(
				readProjectFilesFx(root).pipe(Effect.provide(NodeServices.layer)),
			);
			expect(desktop.config.meta.id).toBe(project.projectId);
			expect(desktop.config.items).toEqual({});
			expect(desktop.resources.map(({ uid }) => uid)).toEqual(
				project.resources.map(({ uid }) => uid),
			);
		} finally {
			await rm(root, {
				recursive: true,
				force: true,
			});
		}
	});

	it("rejects resource filename aliases before any storage mutation or project publication", async () => {
		const storage = createStorageFn();
		const writeFn = vi.spyOn(storage.fileSystem, "writeFx");
		const writeFilesFn = vi.spyOn(storage.fileSystem, "writeFilesFx");
		const removeFn = vi.spyOn(storage.fileSystem, "removeFx");
		const removeFilesFn = vi.spyOn(storage.fileSystem, "removeFilesFx");
		const repository = await Effect.runPromise(createRepositoryFx(storage.fileSystem));
		await expect(
			Effect.runPromise(
				repository.createProjectFx({
					...creation,
					resources: [
						...creation.resources,
						{
							uid: "Hero",
							type: "image",
							bytes: createAlternateTestAvifBytes(),
						},
					],
				}),
			),
		).rejects.toMatchObject({
			_tag: "EditorProjectRepositoryError",
			operation: "create-project",
		});
		expect(writeFn).not.toHaveBeenCalled();
		expect(writeFilesFn).not.toHaveBeenCalled();
		expect(removeFn).not.toHaveBeenCalled();
		expect(removeFilesFn).not.toHaveBeenCalled();
		expect(storage.files.size).toBe(0);
		expect(await Effect.runPromise(repository.listProjectsFx)).toEqual([]);
		expect(
			await Effect.runPromise(repository.readProjectFx(creation.config.meta.id)),
		).toBeNull();
	});

	it("downloads an authored project for desktop edits and opens the uploaded tree in a fresh cloud capability", async () => {
		const root = await mkdtemp(join(tmpdir(), "serakki-remote-project-"));
		const storage = createStorageFn();
		try {
			const repository = await Effect.runPromise(createRepositoryFx(storage.fileSystem));
			let project = await Effect.runPromise(repository.createProjectFx(creation));
			const water = project.config.itemById.get("water");
			if (water === undefined) throw new Error("Missing Water fixture.");
			await Effect.runPromise(
				repository.upsertItemFx({
					projectId: project.projectId,
					expectedRevision: project.revision,
					item: {
						...water,
						title: "Cloud Water",
					},
				}),
			);
			project = await Effect.runPromise(repository.refreshProjectFx(project.projectId));
			await Effect.runPromise(
				repository.replaceConfigFx({
					projectId: project.projectId,
					expectedRevision: project.revision,
					config: {
						...serializeGameConfigFn(project.config),
						meta: {
							...project.config.meta,
							title: "Cloud Project",
						},
					},
				}),
			);
			project = await Effect.runPromise(repository.refreshProjectFx(project.projectId));
			project = await Effect.runPromise(
				repository.saveResourceMetadataFx({
					projectId: project.projectId,
					expectedRevision: project.revision,
					resourceUid: "hero",
					title: "Cloud Hero",
				}),
			);
			const note = await Effect.runPromise(
				repository.createNoteFx({
					projectId: project.projectId,
					content: "Cloud note",
					itemUids: [
						"water",
					],
					resourceUids: [
						"hero",
					],
				}),
			);
			const marker = [
				...storage.files.keys(),
			].find((path) => path.endsWith("/project.json"));
			if (marker === undefined) throw new Error("Missing remote project marker.");
			const prefix = marker.slice(0, -"project.json".length);
			const heroBytes = createAlternateTestAvifBytes();
			await Effect.runPromise(
				storage.fileSystem.writeFx(`${prefix}image/hero.avif`, heroBytes),
			);
			await downloadFn(storage.fileSystem, prefix, root);
			const desktop = await Effect.runPromise(
				readProjectFilesFx(root).pipe(Effect.provide(NodeServices.layer)),
			);
			const notes = await Effect.runPromise(
				Effect.gen(function* () {
					const paths = yield* createProjectPathsFx(root);
					return yield* readProjectNotesFx({
						paths,
						projectId: project.projectId,
					});
				}).pipe(Effect.provide(NodeServices.layer)),
			);
			expect(desktop.config.meta.title).toBe("Cloud Project");
			expect(desktop.config.items.water?.title).toBe("Cloud Water");
			expect(desktop.resources.find(({ uid }) => uid === "hero")?.title).toBe("Cloud Hero");
			expect(new Uint8Array(await readFile(join(root, "image/hero.avif")))).toEqual(
				heroBytes,
			);
			expect(notes).toEqual([
				note,
			]);
			const resources = await Promise.all(
				desktop.resources.map(async ({ uid, type }) => ({
					uid,
					type,
					bytes: new Uint8Array(
						await readFile(
							join(
								root,
								type,
								`${uid}${type === "artwork" || type === "image" ? ".avif" : ".ogg"}`,
							),
						),
					),
				})),
			);
			const desktopWater = desktop.config.items.water;
			if (desktopWater === undefined) throw new Error("Missing downloaded Water fixture.");
			await Effect.runPromise(
				writeProjectFilesFx({
					root,
					next: {
						version: desktop.version,
						marker: {
							...desktop.marker,
							revision: desktop.marker.revision + 1,
						},
						config: {
							...desktop.config,
							meta: {
								...desktop.config.meta,
								title: "Desktop Project",
							},
							items: {
								...desktop.config.items,
								water: {
									...desktopWater,
									title: "Desktop Water",
								},
							},
						},
						resources,
					},
					noteUpdates: [
						{
							...note,
							content: "Desktop note",
							updatedAtMs: note.updatedAtMs + 1,
						},
					],
				}).pipe(Effect.provide(NodeServices.layer)),
			);
			await uploadFn(storage.fileSystem, prefix, root);
			const fresh = await Effect.runPromise(createRepositoryFx(storage.fileSystem));
			const reopened = await Effect.runPromise(fresh.readProjectFx(project.projectId));
			expect(reopened?.title).toBe("Desktop Project");
			expect(reopened?.config.itemById.get("water")?.title).toBe("Desktop Water");
			expect(await Effect.runPromise(fresh.listNotesFx(project.projectId))).toEqual([
				{
					...note,
					content: "Desktop note",
					updatedAtMs: note.updatedAtMs + 1,
				},
			]);
			expect(
				await Effect.runPromise(storage.fileSystem.readFx(`${prefix}image/hero.avif`)),
			).toEqual(heroBytes);
		} finally {
			await rm(root, {
				recursive: true,
				force: true,
			});
		}
	});

	it("catalogs invalid JSON and incomplete resource pairs without poisoning an unrelated project", async () => {
		const storage = createStorageFn();
		const repository = await Effect.runPromise(createRepositoryFx(storage.fileSystem));
		const project = await Effect.runPromise(repository.createProjectFx(creation));
		const marker = [
			...storage.files.keys(),
		].find((path) => path.endsWith("/project.json"));
		if (marker === undefined) throw new Error("Missing project marker.");
		const prefix = marker.slice(0, -"project.json".length);
		await seedInvalidProjectsFn(storage.fileSystem, prefix);
		const candidates = await Effect.runPromise(repository.listProjectsFx);
		expect(candidates.filter(({ type }) => type === "invalid")).toHaveLength(2);
		expect(candidates.filter(({ type }) => type === "valid")).toHaveLength(1);
		expect((await Effect.runPromise(repository.readProjectFx(project.projectId)))?.title).toBe(
			project.title,
		);
		const accepted = await Effect.runPromise(
			repository.saveResourceMetadataFx({
				projectId: project.projectId,
				expectedRevision: project.revision,
				resourceUid: "hero",
				title: "Still writable",
			}),
		);
		expect(accepted.resources.find(({ uid }) => uid === "hero")?.title).toBe("Still writable");
	});

	it("reports rejected uploads as failed writes and allows a fresh read and later retry", async () => {
		const storage = createStorageFn();
		const repository = await Effect.runPromise(createRepositoryFx(storage.fileSystem));
		const project = await Effect.runPromise(repository.createProjectFx(creation));
		const gamePath = [
			...storage.files.keys(),
		].find((path) => path.endsWith("/game.json"));
		if (gamePath === undefined) throw new Error("Missing game file.");
		storage.rejected.add(gamePath);
		const props = {
			projectId: project.projectId,
			expectedRevision: project.revision,
			config: {
				...serializeGameConfigFn(project.config),
				meta: {
					...project.config.meta,
					title: "Accepted after retry",
				},
			},
		};
		await expect(Effect.runPromise(repository.replaceConfigFx(props))).rejects.toMatchObject({
			_tag: "EditorProjectRepositoryError",
			operation: "replace-config",
		});
		const fresh = await Effect.runPromise(createRepositoryFx(storage.fileSystem));
		expect((await Effect.runPromise(fresh.readProjectFx(project.projectId)))?.title).toBe(
			project.title,
		);
		storage.rejected.clear();
		expect((await Effect.runPromise(fresh.replaceConfigFx(props))).title).toBe(
			"Accepted after retry",
		);
	});
});
