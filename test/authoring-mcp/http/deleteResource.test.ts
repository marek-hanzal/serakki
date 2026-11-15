import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { Effect } from "effect";
import { afterEach, expect, it } from "vitest";
import { createTestMaterial } from "~test/artwork-material/support/createTestMaterial";
import { studioTestPayload } from "~test/project-authoring/support/studioTestPayload";
import {
	cleanupMcpHarnesses,
	connectMcpClient,
	createMcpHarness,
	readMcpProjectTokenFn,
} from "./support/createMcpHarness";

afterEach(cleanupMcpHarnesses);

it.each([
	"delete_resource",
	"delete_resources",
] as const)(
	"%s rejects a used resource without deleting earlier unused entries or changing the token",
	async (toolName) => {
		const { ownership, port, repository } = await createMcpHarness();
		const resourceUid = "item-water";
		const config = {
			...studioTestPayload.config,
			materials: [
				...studioTestPayload.config.materials,
				...Array.from(
					{
						length: 20,
					},
					(_, index) => createTestMaterial(`surface-${index}`, resourceUid),
				),
			],
		};
		const project = await Effect.runPromise(
			repository.createProjectFx({
				config,
				resources: [
					...studioTestPayload.resources,
					{
						uid: "unused",
						type: "artwork",
						bytes: studioTestPayload.resources[0].bytes,
					},
				],
				version: {
					major: 1,
					minor: 0,
				},
			}),
		);
		ownership.setProjectContextFn(project.projectId);
		await Effect.runPromise(ownership.startLocalFx);
		const client = await connectMcpClient(port);
		const token = await readMcpProjectTokenFn(client);
		const result = await client.callTool({
			name: toolName,
			arguments:
				toolName === "delete_resource"
					? {
							resourceUid,
							token,
						}
					: {
							resourceUids: [
								"unused",
								resourceUid,
							],
							token,
						},
		});
		expect(result.isError).toBe(true);
		expect(result.content[0]).toMatchObject({
			type: "text",
			text: expect.stringContaining('["materials",0,"artworkUid"]'),
		});
		expect(result.structuredContent).toEqual({
			code: "RESOURCE_IN_USE",
			paths: Array.from(
				{
					length: 20,
				},
				(_, index) => [
					"materials",
					index,
					"artworkUid",
				],
			),
			omittedPaths: 1,
		});
		expect(await readMcpProjectTokenFn(client)).toBe(token);
		expect(await Effect.runPromise(repository.readProjectFx(project.projectId))).toEqual(
			project,
		);
	},
);

it("discovers unused Artwork, deletes the complete batch and Note links, and persists both visual bodies", async () => {
	const { ownership, port, repository } = await createMcpHarness();
	const unusedIds = [
		"unused-a",
		"unused-b",
	];
	const project = await Effect.runPromise(
		repository.createProjectFx({
			config: studioTestPayload.config,
			resources: [
				...studioTestPayload.resources,
				...unusedIds.map((uid) => ({
					uid,
					type: "artwork" as const,
					bytes: studioTestPayload.resources[0].bytes,
				})),
			],
			version: {
				major: 1,
				minor: 0,
			},
		}),
	);
	const note = await Effect.runPromise(
		repository.createNoteFx({
			projectId: project.projectId,
			content: "Keep this direction",
			itemUids: [],
			resourceUids: [
				"item-water",
				...unusedIds,
			],
		}),
	);
	ownership.setProjectContextFn(project.projectId);
	await Effect.runPromise(ownership.startLocalFx);
	const client = await connectMcpClient(port);
	const token = await readMcpProjectTokenFn(client);
	const unused = await client.callTool({
		name: "artwork_collection",
		arguments: {
			filter: "unused",
		},
	});
	expect(unused.structuredContent).toMatchObject({
		matches: unusedIds.map((uid) => ({
			uid,
			type: "artwork",
		})),
	});
	for (const resourceUids of [
		[
			"unused-a",
			"missing",
		],
		[
			"unused-a",
			"unused-a",
		],
		[],
	]) {
		const rejected = await client.callTool({
			name: "delete_resources",
			arguments: {
				resourceUids,
				token,
			},
		});
		expect(rejected.isError).toBe(true);
		expect(await readMcpProjectTokenFn(client)).toBe(token);
		expect(await Effect.runPromise(repository.readProjectFx(project.projectId))).toEqual(
			project,
		);
	}
	const result = await client.callTool({
		name: "delete_resources",
		arguments: {
			resourceUids: unusedIds,
			token,
		},
	});
	expect(result.isError).not.toBe(true);
	expect(result.structuredContent).toMatchObject({
		status: "success",
		resourceUids: unusedIds,
	});
	const nextToken = await readMcpProjectTokenFn(client);
	expect(nextToken).not.toBe(token);
	expect(result.structuredContent).toMatchObject({
		token: nextToken,
	});
	const stale = await client.callTool({
		name: "delete_resources",
		arguments: {
			resourceUids: [
				"item-water",
			],
			token,
		},
	});
	expect(stale.structuredContent).toMatchObject({
		code: "STALE_PROJECT_SNAPSHOT",
	});
	const next = await Effect.runPromise(repository.readProjectFx(project.projectId));
	expect(next?.config).toEqual(project.config);
	expect(next?.resources.map((r) => r.uid)).toEqual([
		"hero",
		"item-water",
	]);
	const notes = await Effect.runPromise(repository.listNotesFx(project.projectId));
	expect(notes).toHaveLength(1);
	expect(notes[0]).toMatchObject({
		noteId: note.noteId,
		content: note.content,
		resourceUids: [
			"item-water",
		],
	});
	expect(notes[0]?.updatedAtMs).toBeGreaterThan(note.updatedAtMs);
	await Effect.runPromise(repository.awaitIdleFx);
	const root = await Effect.runPromise(repository.readProjectRootFx(project.projectId));
	if (root === null) throw new Error("Missing root");
	for (const uid of unusedIds)
		for (const suffix of [
			".avif",
			".pack.avif",
		]) {
			await expect(readFile(join(root, "artwork", uid + suffix))).rejects.toMatchObject({
				code: "ENOENT",
			});
		}
	const saved = JSON.parse(await readFile(join(root, "project.json"), "utf8"));
	expect(saved.resources.map((r: { uid: string }) => r.uid)).toEqual([
		"hero",
		"item-water",
	]);
	const empty = await client.callTool({
		name: "artwork_collection",
		arguments: {
			filter: "unused",
		},
	});
	expect(empty.structuredContent).toMatchObject({
		matches: [],
	});
});
