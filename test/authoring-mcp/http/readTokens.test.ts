import { Effect } from "effect";
import { isMatching, P } from "ts-pattern";
import { afterEach, expect, it } from "vitest";
import { createCollectionProjectFixtureFn } from "./collectionPageToken.test/fixture";
import {
	cleanupMcpHarnesses,
	connectMcpClient,
	createMcpHarness,
	jsonToolInputFn,
	readMcpProjectTokenFn,
	readMcpReceiptTokenFn,
} from "./support/createMcpHarness";

afterEach(cleanupMcpHarnesses);

it("reuses authoring tokens from empty collections and focused reads without parsing text", async () => {
	const { ownership, port, repository } = await createMcpHarness();
	const projectId = await createCollectionProjectFixtureFn(repository)("read-tokens");
	const [note] = await Effect.runPromise(repository.listNotesFx(projectId));
	if (note === undefined) throw new Error("Missing fixture Note.");
	ownership.setProjectContextFn(projectId);
	await Effect.runPromise(ownership.startLocalFx);
	const client = await connectMcpClient(port);
	const token = await readMcpProjectTokenFn(client);
	const query = "nothing-matches-this-query-zzzzzz";
	const emptyCollections = [
		{
			name: "item_collection",
			arguments: {
				query,
			},
		},
		{
			name: "artwork_collection",
			arguments: {
				query,
			},
		},
		{
			name: "audio_collection",
			arguments: {
				query,
				type: "music",
			},
		},
		{
			name: "space_collection",
			arguments: {
				query,
			},
		},
		{
			name: "atmosphere_collection",
			arguments: {
				query,
			},
		},
		{
			name: "note_collection",
			arguments: {
				query,
			},
		},
	];
	for (const request of emptyCollections) {
		const result = await client.callTool(request);
		expect(result.isError, request.name).not.toBe(true);
		expect(result.structuredContent, request.name).toMatchObject({
			token,
		});
		expect(result.structuredContent).not.toHaveProperty("continue");
		expect(result.structuredContent).not.toHaveProperty("preview");
	}

	const requests = [
		...(
			[
				"text",
				"json",
			] as const
		).flatMap((format) => [
			{
				name: "item_read",
				arguments: {
					itemUid: "forge",
					format,
				},
			},
			{
				name: "space_read",
				arguments: {
					spaceUid: "initial",
					format,
				},
			},
			{
				name: "atmosphere_read",
				arguments: {
					atmosphereUid: "atmosphere:default",
					format,
				},
			},
			{
				name: "note_detail",
				arguments: {
					noteId: note.noteId,
					format,
				},
			},
			{
				name: "export_translations",
				arguments: {
					language: "cs",
					format,
				},
			},
			{
				name: "export_translations",
				arguments: {
					language: "cs",
					format,
					missing: true,
				},
			},
		]),
		{
			name: "items_json",
			arguments: {
				itemUids: [
					"forge",
				],
			},
		},
		{
			name: "item_section_read",
			arguments: {
				itemUid: "forge",
				section: "production.lines",
				view: "index",
			},
		},
		{
			name: "item_section_read",
			arguments: {
				itemUid: "forge",
				section: "production",
			},
		},
		{
			name: "item_delete_impact",
			arguments: {
				itemUid: "water",
			},
		},
	];
	for (const request of requests) {
		const result = await client.callTool(request);
		expect(result.isError, request.name).not.toBe(true);
		expect(result.structuredContent, request.name).toMatchObject({
			token,
		});
	}

	const space = await client.callTool({
		name: "space_read",
		arguments: {
			spaceUid: "initial",
			format: "json",
		},
	});
	const spaceReceipt = space.structuredContent;
	if (
		!isMatching(
			{
				token: P.string,
			},
			spaceReceipt,
		)
	)
		throw new Error("Missing Space read token.");
	const edit = await client.callTool({
		name: "edit_space_cells",
		arguments: jsonToolInputFn({
			token: spaceReceipt.token,
			spaceUid: "initial",
			changes: [
				{
					type: "place",
					x: 0,
					y: 0,
					itemUid: "water",
				},
			],
		}),
	});
	expect(edit.isError).not.toBe(true);
	expect(edit.structuredContent).toMatchObject({
		token: expect.any(String),
	});
	expect(readMcpReceiptTokenFn(edit)).not.toBe(token);
	const project = await Effect.runPromise(repository.readProjectFx(projectId));
	expect(project?.config.spaces.find(({ uid }) => uid === "initial")?.board).toEqual([
		{
			x: 0,
			y: 0,
			itemUid: "water",
		},
	]);
});
