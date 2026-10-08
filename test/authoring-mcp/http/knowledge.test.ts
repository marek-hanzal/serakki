import { Effect } from "effect";
import { afterEach, expect, it } from "vitest";
import {
	cleanupMcpHarnesses,
	connectMcpClient,
	createMcpHarness,
} from "./support/createMcpHarness";

afterEach(cleanupMcpHarnesses);

it("admits search and multi-topic reads without project context and rejects ambiguous or partial requests", async () => {
	const { ownership, port } = await createMcpHarness();
	await Effect.runPromise(ownership.startLocalFx);
	const client = await connectMcpClient(port);
	const discovery = await client.callTool({
		name: "knowledge_search",
		arguments: {
			queries: [
				"portable container",
				"revision",
			],
		},
	});
	expect(discovery.isError).not.toBe(true);
	const discoveryText = discovery.content
		.flatMap((block) =>
			block.type === "text"
				? [
						block.text,
					]
				: [],
		)
		.join("\n");
	const address =
		/## (overview|authoring|gameplay|patterns|board) — [^\n]+\nLines: (\d+)–(\d+)/.exec(
			discoveryText,
		);
	if (address === null) throw new Error("Search did not return a fetchable section address.");
	const read = await client.callTool({
		name: "knowledge",
		arguments: {
			excerpts: [
				{
					topic: address[1],
					startLine: Number(address[2]),
					endLine: Number(address[3]),
				},
				{
					topic: "overview",
					startLine: 1,
					endLine: 1,
				},
			],
		},
	});
	expect(read.isError).not.toBe(true);
	const readText = read.content
		.flatMap((block) =>
			block.type === "text"
				? [
						block.text,
					]
				: [],
		)
		.join("\n");
	expect(readText).toContain(`## ${address[1]} — lines ${address[2]}–${address[3]}`);
	expect(readText).toContain("## overview — lines 1–1");
	for (const arguments_ of [
		{
			topic: "gameplay",
			excerpts: [
				{
					topic: "board",
					startLine: 1,
					endLine: 2,
				},
			],
		},
		{
			excerpts: [
				{
					topic: "board",
					startLine: 2,
					endLine: 1,
				},
			],
		},
		{
			excerpts: [
				{
					topic: "board",
					startLine: 0,
					endLine: 1,
				},
			],
		},
		{
			excerpts: [],
		},
		{
			excerpts: [
				{
					topic: "board",
					startLine: 1,
					endLine: 1,
				},
				{
					topic: "gameplay",
					startLine: 1,
					endLine: 999999,
				},
			],
		},
	]) {
		const result = await client.callTool({
			name: "knowledge",
			arguments: arguments_,
		});
		expect(result.isError).toBe(true);
		expect(result.content).not.toEqual(
			expect.arrayContaining([
				expect.objectContaining({
					text: expect.stringContaining("1 | #"),
				}),
			]),
		);
	}
	expect(
		(
			await client.callTool({
				name: "knowledge_search",
				arguments: {
					queries: [
						" ",
					],
				},
			})
		).isError,
	).toBe(true);
});
