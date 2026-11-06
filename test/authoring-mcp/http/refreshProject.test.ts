import { readFile, unlink, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { Effect } from "effect";
import { afterEach, expect, it, vi } from "vitest";

import { studioTestPayload } from "~test/project-authoring/support/studioTestPayload";
import { createTestAvifBytes } from "~test/game-directory-support/fn/createTestAvifBytes";
import {
	cleanupMcpHarnesses,
	connectMcpClient,
	createMcpHarness,
	type McpHarness,
} from "./support/createMcpHarness";
import { graphTextFn, toolJsonFn } from "./graphQuery.test/fixture";

afterEach(cleanupMcpHarnesses);

it("dispatches Refresh to the native owner and rematerializes MCP and graph reads after same-revision external changes", async () => {
	let repository: McpHarness["repository"];
	const refreshFx = vi.fn((projectId: string) =>
		Effect.gen(function* () {
			const { project: fresh, token } = yield* repository.refreshProjectFx(projectId);
			return {
				status: "refreshed" as const,
				projectId: fresh.projectId,
				token,
				revision: fresh.revision,
				itemCount: fresh.config.itemById.size,
				resourceCount: fresh.resources.length,
			};
		}),
	);
	const harness = await createMcpHarness(
		Effect.runPromise,
		undefined,
		undefined,
		undefined,
		refreshFx,
	);
	repository = harness.repository;
	const { ownership, port } = harness;
	const project = await Effect.runPromise(
		repository.createProjectFx({
			version: {
				major: 1,
				minor: 0,
			},
			config: studioTestPayload.config,
			resources: [
				...studioTestPayload.resources,
				{
					uid: "unused",
					type: "artwork",
					bytes: createTestAvifBytes(),
				},
			],
		}),
	);
	ownership.setProjectContextFn(project.projectId);
	await Effect.runPromise(ownership.startLocalFx);
	const client = await connectMcpClient(port);
	const searchFn = () =>
		client.callTool({
			name: "graph_search",
			arguments: {
				query: "water",
			},
		});
	const before = graphTextFn(await searchFn());
	const root = await Effect.runPromise(repository.readProjectRootFx(project.projectId));
	if (root === null) throw new Error("Missing project root.");
	await Effect.runPromise(repository.awaitIdleFx);
	const file = join(root, "project.json");
	const document = JSON.parse(await readFile(file, "utf8"));
	document.config.items.water.title = "Externally changed water";
	document.resources = document.resources.filter(({ uid }: { uid: string }) => uid !== "unused");
	await writeFile(file, JSON.stringify(document));
	await unlink(join(root, "artwork", "unused.avif"));
	expect(
		(await Effect.runPromise(repository.readProjectFx(project.projectId)))?.resources,
	).toHaveLength(3);
	const result = await client.callTool({
		name: "refresh_project",
		arguments: {},
	});
	expect(result.isError, JSON.stringify(result)).not.toBe(true);
	expect(refreshFx).toHaveBeenCalledExactlyOnceWith(project.projectId);
	const fresh = await Effect.runPromise(repository.readProjectFx(project.projectId));
	expect(fresh?.revision).toBe(project.revision);
	expect(fresh?.resources).toHaveLength(2);
	const item = toolJsonFn<{
		token: string;
		item: {
			title: string;
		};
	}>(
		await client.callTool({
			name: "item_read",
			arguments: {
				format: "json",
				itemUid: "water",
			},
		}),
	);
	expect(item.item.title).toBe("Externally changed water");
	const after = graphTextFn(await searchFn());
	expect(after.snapshotId).not.toBe(before.snapshotId);
	expect(after.text).toContain("Externally changed water");
});

it("rejects Refresh without an open project or a native Refresh capability", async () => {
	const { ownership, port, repository } = await createMcpHarness();
	await Effect.runPromise(ownership.startLocalFx);
	const client = await connectMcpClient(port);
	expect(
		(
			await client.callTool({
				name: "refresh_project",
				arguments: {},
			})
		).isError,
	).toBe(true);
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
	ownership.setProjectContextFn(project.projectId);
	const result = await client.callTool({
		name: "refresh_project",
		arguments: {},
	});
	expect(result.isError).toBe(true);
	expect(result.content).toContainEqual({
		type: "text",
		text: expect.stringContaining("unavailable"),
	});
});
