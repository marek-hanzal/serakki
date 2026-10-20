import { Effect } from "effect";
import { afterEach, describe, expect, it, vi } from "vitest";

import { editorTestPayload } from "~test/project-authoring/support/editorTestPayload";
import {
	cleanupMcpHarnesses,
	connectMcpClient,
	createMcpHarness,
	jsonToolInputFn,
} from "./support/createMcpHarness";

afterEach(cleanupMcpHarnesses);

describe("editor MCP item creation", () => {
	it("acknowledges a committed item when renderer notification fails", async () => {
		const notificationError = new Error("renderer disappeared");
		const consoleError = vi.spyOn(console, "error").mockImplementation(() => undefined);
		const { ownership, port, repository } = await createMcpHarness(Effect.runPromise, () => {
			throw notificationError;
		});
		await Effect.runPromise(
			repository.createProjectFx({
				version: {
					major: 1,
					minor: 0,
				},
				config: {
					...editorTestPayload.config,
					meta: {
						...editorTestPayload.config.meta,
						id: "notification-project",
					},
				},
				resources: editorTestPayload.resources,
			}),
		);
		ownership.setProjectContextFn("notification-project");
		await Effect.runPromise(ownership.startLocalFx);
		const client = await connectMcpClient(port);

		const created = await client.callTool({
			name: "create_item",
			arguments: jsonToolInputFn({
				title: "Committed",
				description: "Persists before renderer notification.",
			}),
		});
		expect(created.isError, JSON.stringify(created.content)).not.toBe(true);
		expect(created.content).toMatchObject([
			{
				text: expect.stringContaining("Created item."),
			},
		]);
		expect(
			Array.from(
				(await Effect.runPromise(
					repository.readProjectFx("notification-project"),
				))!.config.itemById.values(),
			).find((item) => item.title === "Committed"),
		).toBeDefined();
		const committed = await Effect.runPromise(repository.readProjectFx("notification-project"));
		const item = Array.from(committed!.config.itemById.values()).find(
			({ title }) => title === "Committed",
		);
		expect(created.structuredContent).toEqual({
			status: "success",
			revision: committed!.revision,
			itemUids: [
				item!.uid,
			],
			lineUids: [],
		});
		expect(consoleError).toHaveBeenCalledWith(
			"Serakki editor could not announce an MCP project mutation.",
			expect.anything(),
		);
	});
});
