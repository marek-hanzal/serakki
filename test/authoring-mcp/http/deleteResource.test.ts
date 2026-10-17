import { access, readFile } from "node:fs/promises";
import { join } from "node:path";
import { Effect } from "effect";
import { afterEach, expect, it, vi } from "vitest";

import { editorTestPayload } from "~test/project-authoring/support/editorTestPayload";
import { createTestAvifBytes } from "~test/game-directory-support/fn/createTestAvifBytes";
import { createTestOggOpusBytesFn } from "~test/game-config-resource/support/createTestOggOpusBytesFn";
import {
	cleanupMcpHarnesses,
	connectMcpClient,
	createMcpHarness,
} from "./support/createMcpHarness";

afterEach(cleanupMcpHarnesses);

it("deletes the exact unused resource and reconciles Note links, while rejecting referenced IDs and stale replays", async () => {
	const notifyFn = vi.fn();
	const { ownership, port, repository } = await createMcpHarness(Effect.runPromise, notifyFn);
	const project = await Effect.runPromise(
		repository.createProjectFx({
			version: {
				major: 1,
				minor: 0,
			},
			config: editorTestPayload.config,
			resources: [
				...editorTestPayload.resources,
				{
					uid: "unused",
					type: "artwork",
					bytes: createTestAvifBytes(),
				},
			],
		}),
	);
	const note = await Effect.runPromise(
		repository.createNoteFx({
			projectId: project.projectId,
			content: "Artwork note",
			itemUids: [],
			resourceUids: [
				"unused",
			],
		}),
	);
	await Effect.runPromise(ownership.startLocalFx);
	const client = await connectMcpClient(port);
	const deleteFn = (resourceUid: string, revision = project.revision) =>
		client.callTool({
			name: "delete_resource",
			arguments: {
				resourceUid,
				revision,
			},
		});
	expect((await deleteFn("unused")).isError).toBe(true);
	ownership.setProjectContextFn(project.projectId);
	for (const resourceUid of [
		"missing",
		"water",
		"item-water",
		"hero",
	])
		expect((await deleteFn(resourceUid)).isError).toBe(true);
	expect(await Effect.runPromise(repository.readProjectFx(project.projectId))).toEqual(project);
	expect(notifyFn).not.toHaveBeenCalled();
	const root = await Effect.runPromise(repository.readProjectRootFx(project.projectId));
	if (root === null) throw new Error("Missing source root.");
	const deleted = await deleteFn("unused");
	expect(deleted.isError, JSON.stringify(deleted)).not.toBe(true);
	const saved = await Effect.runPromise(repository.readProjectFx(project.projectId));
	if (saved === null) throw new Error("Missing saved project.");
	expect(saved.resources.some(({ uid }) => uid === "unused")).toBe(false);
	expect(saved.revision).toBeGreaterThan(project.revision);
	await Effect.runPromise(repository.awaitIdleFx);
	await expect(access(join(root, "artwork", "unused.avif"))).rejects.toMatchObject({
		code: "ENOENT",
	});
	const snapshot = JSON.parse(await readFile(join(root, "project.json"), "utf8"));
	expect(snapshot.resources.some(({ uid }: { uid: string }) => uid === "unused")).toBe(false);
	expect(snapshot.notes[note.noteId].resourceUids).toEqual([]);

	expect(
		(await Effect.runPromise(repository.listNotesFx(project.projectId))).find(
			({ noteId }) => noteId === note.noteId,
		)?.resourceUids,
	).toEqual([]);
	expect(notifyFn).toHaveBeenCalledExactlyOnceWith(project.projectId);
	expect((await deleteFn("unused")).isError).toBe(true);
	expect((await deleteFn("item-water", project.revision)).isError).toBe(true);
	expect(await Effect.runPromise(repository.readProjectFx(project.projectId))).toEqual(saved);
	expect(notifyFn).toHaveBeenCalledOnce();
});

it("uses canonical audio deletion to clear Item and playlist assignments before publishing", async () => {
	const notifyFn = vi.fn();
	const { ownership, port, repository } = await createMcpHarness(Effect.runPromise, notifyFn);
	const project = await Effect.runPromise(
		repository.createProjectFx({
			version: {
				major: 1,
				minor: 0,
			},
			config: {
				...editorTestPayload.config,
				music: {
					playlist: [
						"track",
					],
				},
				items: {
					water: {
						...editorTestPayload.config.items.water,
						music: "track",
					},
				},
			},
			resources: [
				...editorTestPayload.resources,
				{
					uid: "track",
					type: "music",
					bytes: createTestOggOpusBytesFn(),
				},
			],
		}),
	);
	ownership.setProjectContextFn(project.projectId);
	await Effect.runPromise(ownership.startLocalFx);
	const client = await connectMcpClient(port);
	const result = await client.callTool({
		name: "delete_resource",
		arguments: {
			resourceUid: "track",
			revision: project.revision,
		},
	});
	expect(result.isError, JSON.stringify(result)).not.toBe(true);
	const saved = await Effect.runPromise(repository.readProjectFx(project.projectId));
	expect(saved?.config.music?.playlist).toEqual([]);
	expect(saved?.config.itemById.get("water")?.music).toBeUndefined();
	expect(notifyFn).toHaveBeenCalledExactlyOnceWith(project.projectId);
});
