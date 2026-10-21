import { Effect } from "effect";
import { afterEach, describe, expect, it, vi } from "vitest";

import { studioTestPayload } from "~test/project-authoring/support/studioTestPayload";
import {
	cleanupMcpHarnesses,
	connectMcpClient,
	createMcpHarness,
} from "./support/createMcpHarness";

afterEach(cleanupMcpHarnesses);

const readTextFn = (
	result: Awaited<ReturnType<Awaited<ReturnType<typeof connectMcpClient>>["callTool"]>>,
) => {
	const content = result.content[0];
	if (content?.type !== "text") throw new Error("Expected MCP text content.");
	return content.text;
};

describe("Studio MCP project notes", () => {
	it("creates, freshness-guards, and deletes notes while notifying only committed mutations", async () => {
		const notifyProjectChanged = vi.fn();
		const { ownership, port, repository } = await createMcpHarness(
			Effect.runPromise,
			notifyProjectChanged,
		);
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
						id: "note-mutation",
					},
				},
				resources: studioTestPayload.resources,
			}),
		);
		ownership.setProjectContextFn("note-mutation");
		await Effect.runPromise(ownership.startLocalFx);
		const client = await connectMcpClient(port);

		const createdResult = await client.callTool({
			name: "create_note",
			arguments: {
				content: "**MCP idea**",
				resourceUids: [],
				itemUids: [],
			},
		});
		expect(createdResult.isError).not.toBe(true);
		const [created] = await Effect.runPromise(repository.listNotesFx("note-mutation"));
		if (created === undefined) throw new Error("Expected the created note.");
		expect(created.content).toBe("**MCP idea**");
		expect(notifyProjectChanged).toHaveBeenCalledExactlyOnceWith("note-mutation");

		const detail = readTextFn(
			await client.callTool({
				name: "note_detail",
				arguments: {
					noteId: created.noteId,
				},
			}),
		);
		const noteId = detail.match(/^Note ID: (.+)$/m)![1];
		const expectedUpdatedAtMs = Number(detail.match(/^Updated at ms: (\d+)$/m)![1]);
		const editedResult = await client.callTool({
			name: "edit_note",
			arguments: {
				noteId,
				expectedUpdatedAtMs,
				content: "Updated by MCP",
				resourceUids: [],
				itemUids: [],
			},
		});
		expect(editedResult.isError).not.toBe(true);
		const [updated] = await Effect.runPromise(repository.listNotesFx("note-mutation"));
		if (updated === undefined) throw new Error("Expected the updated note.");
		expect(updated.content).toBe("Updated by MCP");
		expect(notifyProjectChanged).toHaveBeenCalledTimes(2);

		const staleEdit = await client.callTool({
			name: "edit_note",
			arguments: {
				noteId: created.noteId,
				expectedUpdatedAtMs: created.updatedAtMs,
				content: "Stale overwrite",
				resourceUids: [],
				itemUids: [],
			},
		});
		expect(staleEdit.isError).toBe(true);
		expect(readTextFn(staleEdit)).toContain("changed after it was read");
		expect(notifyProjectChanged).toHaveBeenCalledTimes(2);

		const staleDelete = await client.callTool({
			name: "delete_note",
			arguments: {
				noteId: created.noteId,
				expectedUpdatedAtMs: created.updatedAtMs,
			},
		});
		expect(staleDelete.isError).toBe(true);
		expect(notifyProjectChanged).toHaveBeenCalledTimes(2);

		const deleted = await client.callTool({
			name: "delete_note",
			arguments: {
				noteId: updated.noteId,
				expectedUpdatedAtMs: updated.updatedAtMs,
			},
		});
		expect(deleted.isError).not.toBe(true);
		expect(await Effect.runPromise(repository.listNotesFx("note-mutation"))).toEqual([]);
		expect(notifyProjectChanged).toHaveBeenCalledTimes(3);
	});
});
