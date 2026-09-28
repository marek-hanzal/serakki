import { Effect } from "effect";
import { afterEach, expect, it } from "vitest";

import type { createMcpDiagnosticHandlerFx } from "~/authoring-mcp/http/createMcpDiagnosticHandlerFx";
import { editorTestConfig } from "~test/project-authoring/support/editorTestPayload";
import {
	cleanupMcpHarnesses,
	connectMcpClient,
	createMcpHarness,
} from "./support/createMcpHarness";

afterEach(cleanupMcpHarnesses);

it("rejects a private ChatGPT download URL through artwork_import without creating a resource", async () => {
	const records: createMcpDiagnosticHandlerFx.Record[] = [];
	const { ownership, port, repository } = await createMcpHarness(
		Effect.runPromise,
		undefined,
		(record) =>
			Effect.sync(() => {
				records.push(record);
			}),
	);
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
				download_url: "https://127.0.0.1/private.png?token=PRIVATE_TOKEN",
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
	await expect
		.poll(() =>
			records.some((record) => record.message === "Editor MCP artwork download rejected"),
		)
		.toBe(true);
	await expect
		.poll(() => records.some((record) => record.message === "Editor MCP tool completed"))
		.toBe(true);
	const started = records.find((record) => record.message === "Editor MCP tool started")!;
	const completed = records.find((record) => record.message === "Editor MCP tool completed")!;
	const rejected = records.find(
		(record) => record.message === "Editor MCP artwork download rejected",
	)!;
	expect(started.body).toContain('"hostname":"127.0.0.1"');
	expect(rejected.body).toContain('Host: "127.0.0.1"');
	expect(rejected.body).toContain("DNS addresses: 127.0.0.1 (IPv4)");
	expect(completed.body).toContain("Outcome: tool error");
	expect(completed.body).not.toContain("127.0.0.1");
	expect(JSON.stringify(records)).not.toContain("private.png");
	expect(JSON.stringify(records)).not.toContain("PRIVATE_TOKEN");
	expect(await Effect.runPromise(repository.readProjectFx(project.projectId))).toEqual(project);
});
