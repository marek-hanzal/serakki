import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { Effect } from "effect";
import { afterEach, expect, it, vi } from "vitest";
import {
	StudioTestUids as U,
	studioTestPayload,
} from "~test/project-authoring/support/studioTestPayload";
import {
	cleanupMcpHarnesses,
	connectMcpClient,
	createMcpHarness,
	createMcpProjectFn,
	jsonToolInputFn,
	type McpHarness,
	readMcpReceiptTokenFn,
} from "./support/createMcpHarness";
import { toolErrorFn, toolJsonFn } from "./support/toolText";

afterEach(cleanupMcpHarnesses);

it("rejects foreign and refreshed authoring publications and chains exact commit tokens", async () => {
	let repository: McpHarness["repository"];
	const notifyFn = vi.fn();
	const harness = await createMcpHarness({
		notifyProjectChangedFn: notifyFn,
		refreshProjectFx: (projectId) =>
			Effect.map(repository.refreshProjectFx(projectId), ({ project: fresh, token }) => ({
				status: "refreshed" as const,
				projectId: fresh.projectId,
				token,
				revision: fresh.revision,
				itemCount: fresh.config.itemById.size,
				resourceCount: fresh.resources.length,
			})),
	});
	repository = harness.repository;
	const createFn = (id: string) =>
		createMcpProjectFn(repository, {
			config: {
				...studioTestPayload.config,
				meta: {
					...studioTestPayload.config.meta,
					id,
				},
			},
			resources: studioTestPayload.resources,
		});
	const clock = vi.spyOn(Date, "now").mockReturnValue(Date.now());
	const [a, b] = await (async () => {
		try {
			return [
				await createFn("token-a"),
				await createFn("token-b"),
			] as const;
		} finally {
			clock.mockRestore();
		}
	})();
	expect(a.revision).toBe(b.revision);

	const { ownership, port } = harness;
	ownership.setProjectContextFn(a.projectId);
	const client = await connectMcpClient(port);
	const readFn = async () =>
		toolJsonFn<{
			token: string;
			item: {
				title: string;
			};
		}>(
			await client.callTool({
				name: "item_read",
				arguments: {
					itemUid: U.water,
					fields: [
						"title",
					],
				},
			}),
		);
	const editFn = (token: string, title: string) =>
		client.callTool({
			name: "edit_items",
			arguments: jsonToolInputFn({
				token,
				items: [
					{
						itemUid: U.water,
						patch: {
							title,
						},
					},
				],
			}),
		});
	const original = await readFn();
	ownership.setProjectContextFn(b.projectId);
	const beforeB = await readFn();
	expect(toolErrorFn(await editFn(original.token, "Wrong project"))).toMatchObject({
		code: "STALE_PROJECT_SNAPSHOT",
	});
	expect(await readFn()).toEqual(beforeB);

	ownership.setProjectContextFn(a.projectId);
	const root = await Effect.runPromise(repository.readProjectRootFx(a.projectId));
	if (root === null) throw new Error("Missing project root.");
	await Effect.runPromise(repository.awaitIdleFx);
	const path = join(root, "project.json");
	const source = JSON.parse(await readFile(path, "utf8"));
	source.config.items[U.water].title = "External title";
	await writeFile(path, JSON.stringify(source));
	const refresh = await client.callTool({
		name: "refresh_project",
		arguments: {},
	});
	const refreshedToken = readMcpReceiptTokenFn(refresh);
	expect(toolJsonFn(refresh)).toEqual({
		token: refreshedToken,
		projectId: a.projectId,
	});
	const refreshed = await Effect.runPromise(repository.readProjectFx(a.projectId));
	expect(refreshed?.revision).toBe(a.revision);
	expect(refreshed?.config.itemById.get(U.water)?.title).toBe("External title");
	expect(toolErrorFn(await editFn(original.token, "Overwrite refresh"))).toMatchObject({
		code: "STALE_PROJECT_SNAPSHOT",
	});
	expect(notifyFn).not.toHaveBeenCalled();

	// A write receipt is exactly one compact JSON text block carrying the accepted token.
	const firstReceipt = await editFn(refreshedToken, "First edit");
	const first = readMcpReceiptTokenFn(firstReceipt);
	expect(firstReceipt.content).toEqual([
		{
			type: "text",
			text: JSON.stringify({
				itemUids: [
					U.water,
				],
				token: first,
			}),
		},
	]);
	const second = readMcpReceiptTokenFn(await editFn(first, "Second edit"));
	expect(
		new Set([
			original.token,
			beforeB.token,
			refreshedToken,
			first,
			second,
		]).size,
	).toBe(5);
	expect(await readFn()).toEqual({
		token: second,
		fields: [
			"title",
		],
		item: {
			title: "Second edit",
		},
	});
	expect(notifyFn.mock.calls).toEqual([
		[
			a.projectId,
		],
		[
			a.projectId,
		],
	]);
});
