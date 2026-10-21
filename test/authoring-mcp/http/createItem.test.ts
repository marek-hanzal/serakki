import { Effect } from "effect";
import { afterEach, describe, expect, it, vi } from "vitest";

import { studioTestPayload } from "~test/project-authoring/support/studioTestPayload";
import {
	cleanupMcpHarnesses,
	connectMcpClient,
	createMcpHarness,
	jsonToolInputFn,
} from "./support/createMcpHarness";

afterEach(cleanupMcpHarnesses);

describe("Studio MCP item creation", () => {
	it("acknowledges a committed item when renderer notification fails", async () => {
		const notificationError = new Error("renderer disappeared");
		vi.spyOn(console, "error").mockImplementation(() => undefined);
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
					...studioTestPayload.config,
					meta: {
						...studioTestPayload.config.meta,
						id: "notification-project",
					},
				},
				resources: studioTestPayload.resources,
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
	});
});
