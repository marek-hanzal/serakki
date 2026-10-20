import { requireConfigItem } from "~test/game-config/support/requireConfigItem";
import { Effect } from "effect";
import { afterEach, describe, expect, it, vi } from "vitest";

import { editorTestPayload } from "~test/project-authoring/support/editorTestPayload";
import {
	cleanupMcpHarnesses,
	connectMcpClient,
	createMcpHarness,
} from "./support/createMcpHarness";

afterEach(cleanupMcpHarnesses);

describe("editor MCP item lifecycle", () => {
	it("uses the impact revision to reject safe deletion and publish one forced Item deletion", async () => {
		const notifyProjectChanged = vi.fn();
		const { ownership, port, repository } = await createMcpHarness(
			Effect.runPromise,
			notifyProjectChanged,
		);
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
						id: "item-lifecycle",
					},
					items: {
						water: {
							...editorTestPayload.config.items.water,
							merge: [
								{
									action: "use",
									effect: "keep",
									target: {
										type: "item",
										itemUid: "water",
									},
								},
							],
						},
					},
				},
				resources: editorTestPayload.resources,
			}),
		);
		ownership.setProjectContextFn("item-lifecycle");
		await Effect.runPromise(ownership.startLocalFx);
		const client = await connectMcpClient(port);

		const project = created;
		const impact = await client.callTool({
			name: "item_delete_impact",
			arguments: {
				itemUid: "water",
			},
		});
		const impactContent = impact.content[0];
		if (impactContent?.type !== "text") throw new Error("Missing delete impact text.");
		expect(impactContent.text).toContain(`Revision: ${project.revision}`);
		expect(impactContent.text).toContain("Safe delete: no");
		expect(impactContent.text).toContain("templates.0.board.0.itemUid");

		const safe = await client.callTool({
			name: "delete_item",
			arguments: {
				itemUid: "water",
				revision: project.revision,
			},
		});
		expect(safe.isError).toBe(true);
		expect(await Effect.runPromise(repository.readProjectFx("item-lifecycle"))).toEqual(
			project,
		);
		const impactRevision = project.revision;
		expect(notifyProjectChanged).not.toHaveBeenCalled();
		const deleted = await client.callTool({
			name: "delete_item",
			arguments: {
				itemUid: "water",
				revision: impactRevision,
				force: true,
			},
		});
		expect(deleted.content).toMatchObject([
			{
				text: expect.stringContaining("Mode: force"),
			},
		]);
		const deletedProject = await Effect.runPromise(repository.readProjectFx("item-lifecycle"));
		expect(deletedProject?.revision).toBeGreaterThan(impactRevision);
		expect(deletedProject?.config.itemById.get("water")).toBeUndefined();
		expect(notifyProjectChanged).toHaveBeenCalledExactlyOnceWith("item-lifecycle");
	});
	it("rejects inherited Item identity and stale revision while admitting an unguarded title edit", async () => {
		const notify = vi.fn();
		const { ownership, port, repository } = await createMcpHarness(Effect.runPromise, notify);
		const created = await Effect.runPromise(
			repository.createProjectFx({
				version: {
					major: 1,
					minor: 0,
				},
				config: editorTestPayload.config,
				resources: editorTestPayload.resources,
			}),
		);
		ownership.setProjectContextFn(created.projectId);
		await Effect.runPromise(ownership.startLocalFx);
		const client = await connectMcpClient(port);
		const inherited = await client.callTool({
			name: "rename_item",
			arguments: {
				itemUid: "toString",
				title: "Must not persist",
				revision: created.revision,
			},
		});
		expect(inherited.isError).toBe(true);
		expect(inherited.content).toMatchObject([
			{
				text: expect.stringContaining("Item toString does not exist"),
			},
		]);
		expect(await Effect.runPromise(repository.readProjectFx(created.projectId))).toEqual(
			created,
		);
		const stale = await client.callTool({
			name: "rename_item",
			arguments: {
				itemUid: "water",
				title: "Stale title",
				revision: created.revision + 1,
			},
		});
		expect(stale.isError).toBe(true);
		expect(await Effect.runPromise(repository.readProjectFx(created.projectId))).toEqual(
			created,
		);
		expect(notify).not.toHaveBeenCalled();
		const titleOnly = await client.callTool({
			name: "rename_item",
			arguments: {
				itemUid: "water",
				title: "Fresh Water",
			},
		});
		expect(titleOnly.isError).not.toBe(true);
		const project = await Effect.runPromise(repository.readProjectFx(created.projectId));
		expect(project?.config.itemById.get("water")).toEqual({
			...requireConfigItem(created.config, "water"),
			title: "Fresh Water",
		});
		expect(project?.resources).toEqual(created.resources);
	});
});
