import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { Effect } from "effect";
import { afterEach, expect, it, vi } from "vitest";

import { editorTestPayload } from "~test/project-authoring/support/editorTestPayload";
import {
	cleanupMcpHarnesses,
	connectMcpClient,
	createMcpHarness,
	jsonToolInputFn,
} from "./support/createMcpHarness";

afterEach(cleanupMcpHarnesses);

it.each([
	{
		kind: "music",
		uid: "hero",
		path: "music.playlist.0",
	},
	{
		kind: "music",
		uid: "missing-track",
		path: "music.playlist.0",
	},
	{
		kind: "sfx",
		uid: "hero",
		path: "sfx.events.item:moved",
	},
	{
		kind: "sfx",
		uid: "missing-effect",
		path: "sfx.events.item:moved",
	},
] as const)(
	"rejects root $kind reference $uid through HTTP MCP before files or notification publish",
	async ({ kind, uid, path }) => {
		const notify = vi.fn();
		const { ownership, port, repository } = await createMcpHarness(Effect.runPromise, notify);
		const project = await Effect.runPromise(
			repository.createProjectFx({
				...editorTestPayload,
				version: {
					major: 1,
					minor: 0,
				},
			}),
		);
		const root = await Effect.runPromise(repository.readProjectRootFx(project.projectId));
		if (root === null) throw new Error("Project root missing.");
		const files = [
			"project.json",
		];
		await Effect.runPromise(repository.awaitIdleFx);
		const before = await Promise.all(files.map((file) => readFile(join(root, file))));
		ownership.setProjectContextFn(project.projectId);
		await Effect.runPromise(ownership.startLocalFx);
		const client = await connectMcpClient(port);
		const patch =
			kind === "music"
				? {
						music: {
							playlist: [
								uid,
							],
						},
					}
				: {
						sfx: {
							events: {
								"item:moved": uid,
							},
						},
					};
		const result = await client.callTool({
			name: "edit_project",
			arguments: jsonToolInputFn({
				revision: project.revision,
				patch,
			}),
		});
		expect(result.isError).toBe(true);
		expect(JSON.stringify(result.content)).toContain(path);
		expect(JSON.stringify(result.content)).toContain(uid);
		expect(await Effect.runPromise(repository.readProjectFx(project.projectId))).toEqual(
			project,
		);
		await Effect.runPromise(repository.awaitIdleFx);
		expect(await Promise.all(files.map((file) => readFile(join(root, file))))).toEqual(before);
		expect(notify).not.toHaveBeenCalled();
	},
);
