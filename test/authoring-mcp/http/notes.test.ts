import { Effect } from "effect";
import { McpServer } from "@modelcontextprotocol/server";
import { isMatching, P } from "ts-pattern";
import { afterEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { McpInputLimits } from "~/authoring-mcp/constant/McpInputLimits";
import { NoteSchema } from "~/project-note/schema/NoteSchema";

import { studioTestPayload } from "~test/project-authoring/support/studioTestPayload";
import {
	cleanupMcpHarnesses,
	connectMcpClient,
	createMcpHarness,
	readMcpProjectTokenFn,
	readMcpReceiptTokenFn,
} from "./support/createMcpHarness";

afterEach(cleanupMcpHarnesses);
afterEach(() => vi.restoreAllMocks());

const readTextFn = (
	result: Awaited<ReturnType<Awaited<ReturnType<typeof connectMcpClient>>["callTool"]>>,
) => {
	const content = result.content[0];
	if (content?.type !== "text") throw new Error("Expected MCP text content.");
	return content.text;
};

describe("Studio MCP project notes", () => {
	it("chains Note writes with the same project token as config reads and rejects stale mutations", async () => {
		const notifyProjectChanged = vi.fn();
		const validateNoteFn = vi.fn();
		const registerToolFn = McpServer.prototype.registerTool;
		vi.spyOn(McpServer.prototype, "registerTool").mockImplementation(function (
			this: McpServer,
			name,
			config,
			callback,
		) {
			if (name === "create_note" && config.inputSchema && "~standard" in config.inputSchema) {
				const standard = config.inputSchema["~standard"];
				if ("validate" in standard && typeof standard.validate === "function") {
					const validateFn = standard.validate;
					vi.spyOn(standard, "validate").mockImplementation((value) => {
						validateNoteFn();
						return validateFn(value);
					});
				}
			}
			return registerToolFn.call(this, name, config, callback);
		});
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
		const token = await readMcpProjectTokenFn(client);
		const rejected = await client.callTool({
			name: "create_note",
			arguments: {
				token,
				content: "Rejected before validating each link",
				itemUids: Array(McpInputLimits.toolElements - 2).fill(null),
				resourceUids: [],
			},
		});
		expect(rejected.isError).toBe(true);
		expect(readTextFn(rejected)).toContain("arguments contain more than the maximum of");
		expect(readTextFn(rejected).length).toBeLessThan(1024);
		expect(validateNoteFn).not.toHaveBeenCalled();
		expect(await Effect.runPromise(repository.listNotesFx("note-mutation"))).toEqual([]);

		const createdResult = await client.callTool({
			name: "create_note",
			arguments: {
				token,
				content: "**MCP idea**",
				resourceUids: [
					"hero",
				],
				itemUids: [
					"water",
				],
			},
		});
		expect(createdResult.isError).not.toBe(true);
		expect(validateNoteFn).toHaveBeenCalledOnce();
		const createdToken = readMcpReceiptTokenFn(createdResult);
		const receipt = createdResult.structuredContent;
		if (
			!isMatching(
				{
					noteId: P.string,
				},
				receipt,
			)
		)
			throw new Error("Missing Note ID in the create_note receipt.");
		const { noteId } = receipt;
		expect(createdToken).not.toBe(token);
		expect(createdToken).toBe(await readMcpProjectTokenFn(client));
		const [created] = await Effect.runPromise(repository.listNotesFx("note-mutation"));
		if (created === undefined) throw new Error("Expected the created note.");
		expect(created.noteId).toBe(noteId);
		expect(created.content).toBe("**MCP idea**");
		expect(notifyProjectChanged).toHaveBeenCalledExactlyOnceWith("note-mutation");

		const collection = await client.callTool({
			name: "note_collection",
			arguments: {},
		});
		expect(collection.isError).not.toBe(true);
		expect(readTextFn(collection)).toContain(`Token: ${createdToken}`);
		expect(readTextFn(collection)).toContain(created.noteId);
		const detail = await client.callTool({
			name: "note_detail",
			arguments: {
				noteId,
			},
		});
		expect(detail.isError).not.toBe(true);
		expect(readTextFn(detail)).toContain(`Token: ${createdToken}`);
		expect(readTextFn(detail)).toContain(created.content);
		const jsonDetail = await client.callTool({
			name: "note_detail",
			arguments: {
				noteId,
				format: "json",
			},
		});
		expect(jsonDetail.isError, readTextFn(jsonDetail)).not.toBe(true);
		const snapshot = z
			.strictObject({
				token: z.string(),
				note: NoteSchema,
			})
			.parse(JSON.parse(readTextFn(jsonDetail)));
		expect(snapshot).toEqual({
			token: createdToken,
			note: created,
		});
		const editedResult = await client.callTool({
			name: "edit_note",
			arguments: {
				noteId: snapshot.note.noteId,
				token: snapshot.token,
				content: "Updated by MCP",
				resourceUids: snapshot.note.resourceUids,
				itemUids: snapshot.note.itemUids,
			},
		});
		expect(editedResult.isError).not.toBe(true);
		const editedToken = readMcpReceiptTokenFn(editedResult);
		expect(editedToken).not.toBe(createdToken);
		const [updated] = await Effect.runPromise(repository.listNotesFx("note-mutation"));
		if (updated === undefined) throw new Error("Expected the updated note.");
		expect(updated).toEqual({
			...created,
			content: "Updated by MCP",
			updatedAtMs: expect.any(Number),
		});
		expect(notifyProjectChanged).toHaveBeenCalledTimes(2);

		const staleEdit = await client.callTool({
			name: "edit_note",
			arguments: {
				noteId: created.noteId,
				token: createdToken,
				content: "Stale overwrite",
				resourceUids: [],
				itemUids: [],
			},
		});
		expect(staleEdit.isError).toBe(true);
		expect(staleEdit.structuredContent).toEqual({
			code: "STALE_PROJECT_SNAPSHOT",
		});
		expect(notifyProjectChanged).toHaveBeenCalledTimes(2);

		const staleDelete = await client.callTool({
			name: "delete_note",
			arguments: {
				noteId: created.noteId,
				token: createdToken,
			},
		});
		expect(staleDelete.isError).toBe(true);
		expect(staleDelete.structuredContent).toEqual({
			code: "STALE_PROJECT_SNAPSHOT",
		});
		expect(notifyProjectChanged).toHaveBeenCalledTimes(2);
		expect(await Effect.runPromise(repository.listNotesFx("note-mutation"))).toEqual([
			updated,
		]);

		const deleted = await client.callTool({
			name: "delete_note",
			arguments: {
				noteId: updated.noteId,
				token: editedToken,
			},
		});
		expect(deleted.isError).not.toBe(true);
		const deletedToken = readMcpReceiptTokenFn(deleted);
		expect(deletedToken).not.toBe(editedToken);
		expect(deletedToken).toBe(await readMcpProjectTokenFn(client));
		expect(await Effect.runPromise(repository.listNotesFx("note-mutation"))).toEqual([]);
		expect(notifyProjectChanged).toHaveBeenCalledTimes(3);
	});
});
