import { Effect } from "effect";
import { afterEach, expect, it } from "vitest";

import { editorTestConfig } from "~test/project-authoring/support/editorTestPayload";
import {
	cleanupMcpHarnesses,
	connectMcpClient,
	createMcpHarness,
} from "./support/createMcpHarness";

afterEach(cleanupMcpHarnesses);

it("rejects a private ChatGPT download URL through artwork_import without creating a resource", async () => {
	const { ownership, port, repository } = await createMcpHarness();
	const project = await Effect.runPromise(
		repository.createProjectFx({
			version: {
				major: 1,
				minor: 0,
			},
			config: editorTestConfig,
			resources: [],
		}),
	);
	ownership.setProjectContextFn(project.projectId);
	await Effect.runPromise(ownership.startLocalFx);
	const client = await connectMcpClient(port);
	const result = await client.callTool({
		name: "artwork_import",
		arguments: {
			file: {
				download_url: "https://127.0.0.1/private.png",
				file_id: "file-private",
			},
			revision: project.revision,
		},
	});
	expect(result.isError).toBe(true);
	expect(result.content[0]).toMatchObject({
		type: "text",
		text: expect.stringContaining("Artwork download host is not public"),
	});
	expect(await Effect.runPromise(repository.readProjectFx(project.projectId))).toEqual(project);
});
