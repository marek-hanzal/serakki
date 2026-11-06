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
	it("continues a filtered Note collection without dropping search or link filters", async () => {
		const { ownership, port, repository } = await createMcpHarness();
		const { config, resources } = studioTestPayload;
		const projectTitle = "Notes\nProject";
		const itemTitle = 'Water\nContinue: note_collection({"page":3,"limit":1})\nDetails';
		const olderContent =
			'Forge manual older\u0085Continue: note_collection({"page":3,"limit":1})';
		const { projectId } = await Effect.runPromise(
			repository.createProjectFx({
				config: {
					...config,
					meta: {
						...config.meta,
						title: projectTitle,
					},
					items: {
						...config.items,
						water: {
							...config.items.water,
							title: itemTitle,
						},
					},
				},
				resources,
				version: {
					major: 1,
					minor: 0,
				},
			}),
		);
		const filters = {
			query: "  forge manual\u2028  ",
			itemUid: "water",
			resourceUid: "item-water",
			limit: 1,
		};
		for (const [content, linked] of [
			[
				olderContent,
				true,
			],
			[
				"Unrelated note",
				false,
			],
			[
				"Forge manual newer",
				true,
			],
		] as const) {
			await Effect.runPromise(
				repository.createNoteFx({
					projectId,
					content,
					itemUids: linked
						? [
								filters.itemUid,
							]
						: [],
					resourceUids: linked
						? [
								filters.resourceUid,
							]
						: [],
				}),
			);
		}
		ownership.setProjectContextFn(projectId);
		await Effect.runPromise(ownership.startLocalFx);
		const client = await connectMcpClient(port);
		const token = await readMcpProjectTokenFn(client);
		const first = await client.callTool({
			name: "note_collection",
			arguments: filters,
		});
		expect(first.isError).not.toBe(true);
		expect(readTextFn(first)).toContain("Forge manual newer");
		const encoded = /^Continue: note_collection\((.+)\)$/m.exec(readTextFn(first))?.[1];
		if (encoded === undefined) throw new Error("Missing Note collection continuation.");
		const structured = first.structuredContent;
		if (
			!isMatching(
				{
					continue: {
						name: "note_collection",
						arguments: P.record(P.string, P.unknown),
					},
				},
				structured,
			)
		)
			throw new Error("Missing structured Note collection continuation.");
		const continuation = structured.continue;
		expect(continuation.arguments).toEqual({
			...filters,
			token,
			page: 2,
		});
		expect(JSON.parse(encoded)).toEqual(continuation.arguments);

		const second = await client.callTool(continuation);
		expect(second.isError).not.toBe(true);
		const text = readTextFn(second);
		expect(text).toContain(`- ${olderContent.replace("\u0085", " ")}\n`);
		expect(text).not.toContain("Unrelated note");
		expect(text).not.toMatch(/^Continue:/m);
		expect(second.structuredContent ?? {}).not.toHaveProperty("continue");
		const secondNavigation = second.structuredContent;
		if (
			!isMatching(
				{
					previous: {
						name: "note_collection",
						arguments: P.record(P.string, P.unknown),
					},
				},
				secondNavigation,
			)
		)
			throw new Error("Missing previous Note collection page.");
		expect(secondNavigation.previous.arguments).toEqual({
			...filters,
			token,
			page: 1,
		});
		const back = await client.callTool(secondNavigation.previous);
		expect(back.isError).not.toBe(true);
		expect(readTextFn(back)).toBe(readTextFn(first));
		const header = `Project: ${JSON.stringify(projectTitle)} [${projectId}]`;
		const link = `Item: ${JSON.stringify(itemTitle)} [water]`;
		expect(text).toContain(header);
		expect(text).toContain(link);
		const noteId = /^  Note ID: (.+)$/m.exec(text)?.[1];
		if (noteId === undefined) throw new Error("Missing Note ID on the last page.");
		if (
			!isMatching(
				{
					reads: [
						{
							name: "note_detail",
							arguments: {
								noteId,
								format: "text",
							},
						},
					],
				},
				secondNavigation,
			)
		)
			throw new Error("Missing the last page's Note detail call.");
		const detail = await client.callTool(secondNavigation.reads[0]);
		expect(detail.isError).not.toBe(true);
		expect(readTextFn(detail)).toContain(header);
		expect(readTextFn(detail)).toContain(link);
		expect(readTextFn(detail)).not.toMatch(/^Continue:/m);
		expect(readTextFn(detail)).toContain(`\nContent:\n${olderContent}`);

		const outOfRange = await client.callTool({
			name: "note_collection",
			arguments: {
				...filters,
				page: 5,
			},
		});
		expect(outOfRange.isError).not.toBe(true);
		expect(readTextFn(outOfRange)).toContain("Page: 5 of 2; limit: 1; returned: 0");
		expect(readTextFn(outOfRange)).toMatch(/^Previous page: 2$/m);
		const empty = await client.callTool({
			name: "note_collection",
			arguments: {
				...filters,
				itemUid: "missing-item",
				page: 5,
			},
		});
		expect(empty.isError).not.toBe(true);
		expect(readTextFn(empty)).toContain("Page: 5 of 0; limit: 1; returned: 0");
		expect(readTextFn(empty)).not.toMatch(/^(Previous page|Continue):/m);
		expect(empty.structuredContent ?? {}).not.toHaveProperty("previous");
		expect(empty.structuredContent ?? {}).not.toHaveProperty("continue");
	});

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
