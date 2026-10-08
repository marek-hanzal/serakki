import { Effect } from "effect";
import { afterEach, describe, expect, it, vi } from "vitest";

import { editorTestPayload } from "~test/project-authoring/support/editorTestPayload";
import { createDraftFn } from "~/item-authoring/fn/createDraftFn";
import {
	cleanupMcpHarnesses,
	connectMcpClient,
	createMcpHarness,
	jsonToolInputFn,
} from "./support/createMcpHarness";

afterEach(cleanupMcpHarnesses);

describe("editor MCP item editing", () => {
	it("replaces supplied simple fields, clears null fields, and preserves the rest", async () => {
		const notifyProjectChanged = vi.fn();
		const { ownership, port, repository } = await createMcpHarness(
			Effect.runPromise,
			notifyProjectChanged,
		);
		const water = {
			...editorTestPayload.config.items.water,
			keywords: "drink\nfresh liquid",
			ui: "simple" as const,
		};
		const producer = {
			...createDraftFn({
				resourceUid: editorTestPayload.resources[0]?.uid ?? "missing-asset",
				uid: "producer-uid",
			}),
			uid: "producer:test",
			title: "Test Producer",
			description: "Existing item.",
		};
		const created = await Effect.runPromise(
			repository.createProjectFx({
				version: {
					major: 1,
					minor: 0,
				},
				config: {
					...editorTestPayload.config,
					meta: {
						...editorTestPayload.config.meta,
						id: "edit-simple-project",
					},
					items: {
						...editorTestPayload.config.items,
						[producer.uid]: producer,
						water: {
							...water,
							description: "Existing water.",
						},
					},
				},
				resources: editorTestPayload.resources,
			}),
		);
		ownership.setProjectContextFn("edit-simple-project");
		await Effect.runPromise(ownership.startLocalFx);
		const client = await connectMcpClient(port);
		const readConfig = async (itemUid: string) => {
			const result = await client.callTool({
				name: "item_read",
				arguments: {
					format: "json",
					itemUid,
				},
			});
			const content = result.content[0];
			if (content?.type !== "text") throw new Error(`Missing item_read text for ${itemUid}.`);
			return JSON.parse(content.text);
		};
		const waterConfig = {
			revision: created.revision,
			item: {
				...water,
				description: "Existing water.",
			},
		};
		expect(await readConfig("water")).toEqual(waterConfig);
		expect(await readConfig(producer.uid)).toEqual({
			revision: created.revision,
			item: producer,
		});

		const edited = await client.callTool({
			name: "edit_item",
			arguments: jsonToolInputFn({
				itemUid: "water",
				revision: waterConfig.revision,
				patch: {
					description: null,
					keywords: null,
					title: "Fresh Water",
				},
			}),
		});
		const project = await Effect.runPromise(repository.readProjectFx("edit-simple-project"));
		if (project === null) throw new Error("Expected the edited project.");
		expect(edited).toMatchObject({
			content: [
				{
					text: [
						"Edited item.",
						"UID: water",
						`Revision: ${project.revision}`,
						"Replaced: description, keywords, title",
					].join("\n"),
				},
			],
		});
		expect(project.config.itemById.get("water")).toEqual({
			...water,
			description: undefined,
			keywords: undefined,
			title: "Fresh Water",
		});
		expect(notifyProjectChanged).toHaveBeenCalledExactlyOnceWith("edit-simple-project");
		const stale = await client.callTool({
			name: "edit_item",
			arguments: jsonToolInputFn({
				itemUid: "water",
				revision: waterConfig.revision,
				patch: {
					title: "Stale title",
				},
			}),
		});
		expect(stale).toMatchObject({
			isError: true,
			content: [
				{
					text: expect.stringContaining(
						`Revision ${created.revision} is stale; the open project is at revision ${project.revision}.`,
					),
				},
			],
		});

		for (const patch of [
			{},
			{
				id: "renamed-water",
			},
			{},
			{
				uid: "forced-water",
			},
		]) {
			const rejected = await client.callTool({
				name: "edit_item",
				arguments: jsonToolInputFn({
					itemUid: "water",
					patch,
				}),
			});
			expect(rejected.isError, JSON.stringify(patch)).toBe(true);
		}
		expect(notifyProjectChanged).toHaveBeenCalledOnce();
		expect(
			(await Effect.runPromise(repository.readProjectFx("edit-simple-project")))?.revision,
		).toBe(project.revision);
	});
});
