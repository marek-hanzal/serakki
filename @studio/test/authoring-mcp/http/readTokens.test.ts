import { JobTestUids as U } from "~test/production-job/support/jobTestConfig";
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
	ownership.setProjectContextFn(projectId);
	await Effect.runPromise(ownership.startLocalFx);
	const client = await connectMcpClient(port);
	const token = await readMcpProjectTokenFn(client);
	const empty = await client.callTool({
		name: "space_collection",
		arguments: {
			query: "nothing-matches-this-query-zzzzzz",
		},
	});
	expect(empty.isError).not.toBe(true);
	expect(empty.structuredContent).toMatchObject({
		token,
		matches: [],
	});
	expect(empty.structuredContent).not.toHaveProperty("continue");

	const space = await client.callTool({
		name: "space_read",
		arguments: {
			spaceUid: U.initial,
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
			spaceUid: U.initial,
			changes: [
				{
					type: "place",
					x: 0,
					y: 0,
					itemUid: U.water,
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
	expect(project?.config.spaces.find(({ uid }) => uid === U.initial)?.board).toEqual([
		{
			x: 0,
			y: 0,
			itemUid: U.water,
		},
	]);
});
