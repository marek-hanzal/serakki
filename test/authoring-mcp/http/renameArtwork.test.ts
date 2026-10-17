import { readFile, stat } from "node:fs/promises";
import { join } from "node:path";
import { Effect } from "effect";
import { afterEach, expect, it, vi } from "vitest";
import { editorTestPayload } from "~test/project-authoring/support/editorTestPayload";
import {
	cleanupMcpHarnesses,
	connectMcpClient,
	createMcpHarness,
} from "./support/createMcpHarness";

afterEach(cleanupMcpHarnesses);

it("admits only Artwork title writes and rejects stale replays without changing bytes or references", async () => {
	const notify = vi.fn();
	const { ownership, port, repository } = await createMcpHarness(Effect.runPromise, notify);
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
	await Effect.runPromise(ownership.startLocalFx);
	const client = await connectMcpClient(port);
	const rename = (argumentsValue: Record<string, unknown>) =>
		client.callTool({
			name: "rename_artwork",
			arguments: argumentsValue,
		});
	const input = {
		artworkId: "item-water",
		title: "  Water drop  ",
		revision: project.revision,
	};
	expect((await rename(input)).isError).toBe(true);
	ownership.setProjectContextFn(project.projectId);
	const root = await Effect.runPromise(repository.readProjectRootFx(project.projectId));
	const location = await Effect.runPromise(
		repository.readResourceLocationFx({
			projectId: project.projectId,
			resourceUid: input.artworkId,
		}),
	);
	if (root === null || location === null) throw new Error("Artwork source missing.");
	const beforeBytes = await readFile(location.path);
	const beforeStat = await stat(location.path);
	const response = await rename(input);
	expect(response.isError).not.toBe(true);
	const saved = await Effect.runPromise(repository.readProjectFx(project.projectId));
	if (saved === null) throw new Error("Saved project missing.");
	expect(saved.revision).toBeGreaterThan(project.revision);
	expect(saved.config).toEqual(project.config);
	expect(saved.resources).toEqual(
		project.resources.map((resource) =>
			resource.uid === input.artworkId
				? {
						...resource,
						title: "Water drop",
					}
				: resource,
		),
	);
	expect(notify).toHaveBeenCalledExactlyOnceWith(project.projectId);
	expect(response.content).toContainEqual({
		type: "text",
		text: expect.stringContaining(`Revision: ${saved.revision}`),
	});
	await Effect.runPromise(repository.awaitIdleFx);
	const snapshot = JSON.parse(await readFile(join(root, "project.json"), "utf8"));
	expect(snapshot.resources).toContainEqual({
		uid: input.artworkId,
		type: "artwork",
		title: "Water drop",
	});

	const collection = await client.callTool({
		name: "artwork_collection",
		arguments: {},
	});
	expect(collection.content).toContainEqual({
		type: "text",
		text: expect.stringContaining("Water drop"),
	});
	for (const rejected of [
		input,
		{
			...input,
			artworkId: "hero",
			revision: saved.revision,
		},
		{
			...input,
			artworkId: "missing",
			revision: saved.revision,
		},
		{
			artworkId: input.artworkId,
			title: "Overwrite without revision",
		},
	]) {
		expect((await rename(rejected)).isError).toBe(true);
		expect(await Effect.runPromise(repository.readProjectFx(project.projectId))).toEqual(saved);
	}
	expect(notify).toHaveBeenCalledTimes(1);
	expect(await readFile(location.path)).toEqual(beforeBytes);
	expect((await stat(location.path)).mtimeMs).toBe(beforeStat.mtimeMs);
	expect(
		(await Effect.runPromise(repository.refreshProjectFx(project.projectId))).resources,
	).toEqual(saved.resources);
});
