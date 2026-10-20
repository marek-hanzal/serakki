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

it("rejects a wrong-type Music reference through HTTP without publishing the project", async () => {
	const uid = "hero";
	const path = "music.playlist.0";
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
	ownership.setProjectContextFn(project.projectId);
	await Effect.runPromise(ownership.startLocalFx);
	const client = await connectMcpClient(port);
	const patch = {
		music: {
			playlist: [
				uid,
			],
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
	expect(await Effect.runPromise(repository.readProjectFx(project.projectId))).toEqual(project);
	expect(notify).not.toHaveBeenCalled();
});
