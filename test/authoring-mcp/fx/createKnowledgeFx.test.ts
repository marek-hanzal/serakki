import type { KnowledgeTopicSchema } from "~/authoring-mcp/schema/KnowledgeTopicSchema";
import { Effect } from "effect";
import { describe, expect, it } from "vitest";
import { createKnowledgeFx } from "~/authoring-mcp/fx/createKnowledgeFx";
import { KnowledgeInputSchema } from "~/authoring-mcp/schema/KnowledgeInputSchema";
import { KnowledgeSearchInputSchema } from "~/authoring-mcp/schema/KnowledgeSearchInputSchema";

const sources: Readonly<Record<KnowledgeTopicSchema.Type, string>> = {
	overview: "# Handbook\n\nChoose a topic.\n",
	authoring:
		"# Saved writes\n\n## Revision guards\n\nHint: CAS, freshness\n\nPreserve fields when replacing a value.\n",
	gameplay: [
		"# Engine",
		"",
		"## Portable containers",
		"",
		"Hint: bag, inventory transport",
		"",
		"The receiver transports the incoming Item.",
		"",
		"````js",
		"const destination = { type: 'inventory', templateUid: bagUid };",
		"# Example heading inside fenced code",
		"```",
		"const stillInside = true;",
		"````",
		"",
		"**Pitfall:** destroying the owner destroys its contents.",
		"",
		"## Motion",
		"",
		"Wolves can wander to eligible cells.",
		"",
	].join("\n"),
	patterns: "# Economy\n\n## Resource chains\n\nConnect a mine to a foundry.\n",
	board: "# Live Board\n\n## Dispatch\n\nA queued request needs Tick before completion.\n",
};

const searchInputFn = (queries: string[], limit = 6) =>
	KnowledgeSearchInputSchema.parse({
		queries,
		limit,
	});

describe("pinned knowledge discovery and reads", () => {
	it("combines exact inclusive ranges, merges overlaps and preserves caller data", async () => {
		const knowledge = await Effect.runPromise(createKnowledgeFx(sources));
		const input = KnowledgeInputSchema.parse({
			excerpts: [
				{
					topic: "gameplay",
					startLine: 7,
					endLine: 10,
				},
				{
					topic: "board",
					startLine: 3,
					endLine: 5,
				},
				{
					topic: "gameplay",
					startLine: 5,
					endLine: 8,
				},
				{
					topic: "gameplay",
					startLine: 16,
					endLine: 16,
				},
			],
		});
		const original = structuredClone(input);
		const text = await Effect.runPromise(knowledge.readFx(input));
		expect(text).toBe(
			[
				"## gameplay — lines 5–10 of 20",
				"",
				"5 | Hint: bag, inventory transport",
				"6 | ",
				"7 | The receiver transports the incoming Item.",
				"8 | ",
				"9 | ````js",
				"10 | const destination = { type: 'inventory', templateUid: bagUid };",
				"",
				"## gameplay — lines 16–16 of 20",
				"",
				"16 | **Pitfall:** destroying the owner destroys its contents.",
				"",
				"## board — lines 3–5 of 5",
				"",
				"3 | ## Dispatch",
				"4 | ",
				"5 | A queued request needs Tick before completion.",
			].join("\n"),
		);
		expect(input).toEqual(original);
	});

	it("rejects invalid later ranges and oversized combined UTF-8 output without partial content", async () => {
		const knowledge = await Effect.runPromise(
			createKnowledgeFx({
				...sources,
				patterns: `# Unicode\n${"🐺".repeat(9000)}\n`,
			}),
		);
		await expect(
			Effect.runPromise(
				knowledge.readFx(
					KnowledgeInputSchema.parse({
						excerpts: [
							{
								topic: "gameplay",
								startLine: 3,
								endLine: 7,
							},
							{
								topic: "board",
								startLine: 1,
								endLine: 6,
							},
						],
					}),
				),
			),
		).rejects.toThrow("topic has 5 lines");
		await expect(
			Effect.runPromise(
				knowledge.readFx(
					KnowledgeInputSchema.parse({
						excerpts: [
							{
								topic: "overview",
								startLine: 1,
								endLine: 3,
							},
							{
								topic: "patterns",
								startLine: 2,
								endLine: 2,
							},
						],
					}),
				),
			),
		).rejects.toThrow("exceeds 32 KiB");
	});

	it("retrieves complete recipe boundaries and fairly interleaves independent fuzzy queries", async () => {
		const knowledge = await Effect.runPromise(createKnowledgeFx(sources));
		const text = await Effect.runPromise(
			knowledge.searchFx(
				searchInputFn(
					[
						"portable contaners",
						"resource chains",
						"portable contaners",
					],
					2,
				),
			),
		);
		expect(text).toContain("showing 2");
		expect(text).toContain("gameplay — Engine > Portable containers\nLines: 3–16");
		expect(text).toContain("patterns — Economy > Resource chains\nLines: 3–5");
		expect(text).not.toContain("## gameplay — Engine > Example heading");
		const recipe = await Effect.runPromise(
			knowledge.readFx(
				KnowledgeInputSchema.parse({
					excerpts: [
						{
							topic: "gameplay",
							startLine: 3,
							endLine: 16,
						},
					],
				}),
			),
		);
		expect(recipe).toContain("10 | const destination");
		expect(recipe).toContain("16 | **Pitfall:");
		const aliases = await Effect.runPromise(
			knowledge.searchFx(
				searchInputFn([
					"bag",
					"Wolves",
				]),
			),
		);
		expect(aliases).toContain("Portable containers");
		expect(aliases).toContain("Motion");
	});

	it("returns an explicit bounded empty overview when a query has no matches", async () => {
		const knowledge = await Effect.runPromise(createKnowledgeFx(sources));
		const text = await Effect.runPromise(
			knowledge.searchFx(
				searchInputFn([
					"qzxvplmxyz",
				]),
			),
		);
		expect(text).toContain("0 matching sections; showing 0");
		expect(text).not.toContain("## gameplay");
	});

	it("omits whole search hits at the byte budget and reports omitted matches", async () => {
		const topic = Array.from(
			{
				length: 12,
			},
			(_, index) =>
				`## Container ${index} ${"🐺".repeat(150)}\n\nA portable container with a room.\n`,
		).join("\n");
		const knowledge = await Effect.runPromise(
			createKnowledgeFx({
				...sources,
				gameplay: topic,
			}),
		);
		const text = await Effect.runPromise(
			knowledge.searchFx(
				searchInputFn(
					[
						"portable container",
					],
					12,
				),
			),
		);
		expect(Buffer.byteLength(text, "utf8")).toBeLessThanOrEqual(8 * 1024);
		expect(text).toMatch(/[1-9]\d* omitted by result\/8 KiB limits/);
		expect(text.match(/## gameplay/g)?.length).toBeLessThan(12);
		expect(text).toContain("Fetch exact ranges");
	});
});
