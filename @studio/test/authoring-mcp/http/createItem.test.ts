import { Effect } from "effect";
import { afterEach, describe, expect, it, vi } from "vitest";

import {
	StudioTestUids as U,
	studioTestPayload,
} from "~test/project-authoring/support/studioTestPayload";
import { createTestMaterial } from "~test/artwork-material/support/createTestMaterial";
import {
	cleanupMcpHarnesses,
	createMcpHarness,
	jsonToolInputFn,
	readMcpProjectTokenFn,
} from "./support/createMcpHarness";
import { toolJsonFn } from "./support/toolText";

afterEach(cleanupMcpHarnesses);

describe("Studio MCP item creation", () => {
	it("acknowledges a committed item when renderer notification fails", async () => {
		const notificationError = new Error("renderer disappeared");
		vi.spyOn(console, "error").mockImplementation(() => undefined);
		const { client, repository, token } = await createMcpHarness({
			notifyProjectChangedFn: () => {
				throw notificationError;
			},
			project: {
				config: {
					...studioTestPayload.config,
					materials: [
						createTestMaterial(6001, U.waterArtwork, "material-default"),
						...studioTestPayload.config.materials,
					],
					meta: {
						...studioTestPayload.config.meta,
						id: "notification-project",
					},
				},
				resources: studioTestPayload.resources,
			},
		});

		const created = await client.callTool({
			name: "create_item",
			arguments: jsonToolInputFn({
				token,
				title: "Committed",
				description: "Persists before renderer notification.",
			}),
		});
		expect(created.isError, JSON.stringify(created.content)).not.toBe(true);
		const committed = await Effect.runPromise(repository.readProjectFx("notification-project"));
		const item = Array.from(committed!.config.itemById.values()).find(
			({ title }) => title === "Committed",
		);
		expect(item?.artwork.materialUid).toEqual(6001);
		expect(toolJsonFn(created)).toEqual({
			token: await readMcpProjectTokenFn(client),
			itemUids: [
				item!.uid,
			],
			lineUids: [],
		});
	});
});
