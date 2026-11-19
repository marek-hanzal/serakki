import { Effect } from "effect";
import { afterEach, expect, it } from "vitest";

import type { createMcpDiagnosticHandlerFx } from "~studio/authoring-mcp/fx/createMcpDiagnosticHandlerFx";
import { studioTestConfig } from "~test/project-authoring/support/studioTestPayload";
import {
	cleanupMcpHarnesses,
	connectMcpClient,
	readMcpProjectTokenFn,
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
			config: studioTestConfig,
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
			token: await readMcpProjectTokenFn(client),
		},
	});
	expect(result.isError).toBe(true);
	await expect
		.poll(() =>
			records.some((record) => record.message === "Studio MCP artwork download rejected"),
		)
		.toBe(true);
	await expect
		.poll(() => records.some((record) => record.message === "Studio MCP tool completed"))
		.toBe(true);
	const completed = records.find((record) => record.message === "Studio MCP tool completed")!;
	expect(completed.body).not.toContain("127.0.0.1");
	expect(JSON.stringify(records)).not.toContain("private.png");
	expect(JSON.stringify(records)).not.toContain("PRIVATE_TOKEN");
	expect(await Effect.runPromise(repository.readProjectFx(project.projectId))).toEqual(project);
});
