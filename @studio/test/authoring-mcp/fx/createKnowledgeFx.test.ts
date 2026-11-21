// long-file: 317 lines; createKnowledgeFx read and search scenarios on one mocked knowledge catalog; the bulk is literal topic fixtures and byte-budget cases.
import { KnowledgeTopicSchema } from "~studio/authoring-mcp/schema/KnowledgeTopicSchema";
import { Effect } from "effect";
import { describe, expect, it, vi } from "vitest";
import { createKnowledgeFx } from "~studio/authoring-mcp/fx/createKnowledgeFx";
import { KnowledgeInputSchema } from "~studio/authoring-mcp/schema/KnowledgeInputSchema";
import { KnowledgeSearchInputSchema } from "~studio/authoring-mcp/schema/KnowledgeSearchInputSchema";

interface TopicFixture {
	readonly topic: KnowledgeTopicSchema.Type;
	readonly parent?: KnowledgeTopicSchema.Type;
	readonly description: string;
	readonly text: string;
}

const catalogFixture = vi.hoisted(
	(): {
		current?: readonly TopicFixture[];
	} => ({}),
);

vi.mock("~studio/authoring-mcp/constant/KnowledgeCatalog", async (importOriginal) => {
	const actual =
		await importOriginal<typeof import("~studio/authoring-mcp/constant/KnowledgeCatalog")>();
	return {
		get KnowledgeCatalog() {
			return catalogFixture.current ?? actual.KnowledgeCatalog;
		},
	};
});

const sources: readonly TopicFixture[] = [
	{
		topic: "overview",
		description: "Start here",
		text: "# Handbook\n\nChoose a topic.\n",
	},
	{
		topic: "authoring-project",
		parent: "overview",
		description: "Saved writes",
		text: "# Saved writes\n\n## Revision guards\n\nHint: CAS, freshness\n\nPreserve fields when replacing a value.\n",
	},
	{
		topic: "gameplay",
		description: "Engine semantics",
		text: [
			"# Engine",
			"",
			"## Portable containers",
			"",
			"Hint: bag, inventory transport",
			"",
			"The receiver transports the incoming Item.",
			"",
			"````js",
			"const destination = { type: 'inventory', spaceUid: bagUid };",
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
	},
	{
		topic: "patterns",
		description: "Economy",
		text: "# Economy\n\n## Resource chains\n\nConnect a mine to a foundry.\n",
	},
	{
		topic: "board",
		description: "Live Board",
		text: "# Live Board\n\n## Dispatch\n\nA queued request needs Tick before completion.\n",
	},
];

const acquireFixtureKnowledgeFn = (entries: readonly TopicFixture[] = sources) => {
	catalogFixture.current = entries;
	try {
		return Effect.runSync(createKnowledgeFx());
	} finally {
		delete catalogFixture.current;
	}
};

const searchInputFn = (queries: string[], limit = 6) =>
	KnowledgeSearchInputSchema.parse({
		queries,
		limit,
	});

describe("pinned knowledge discovery and reads", () => {
	it("reads every advertised bundled topic completely within the tool response budget", async () => {
		const knowledge = await Effect.runPromise(createKnowledgeFx());
		for (const topic of KnowledgeTopicSchema.options) {
			const { text } = await Effect.runPromise(
				knowledge.readFx({
					topic,
				}),
			);
			expect(Buffer.byteLength(text, "utf8")).toBeGreaterThan(0);
			expect(Buffer.byteLength(text, "utf8")).toBeLessThanOrEqual(32 * 1024);
		}
	});

	it("combines exact inclusive ranges, interactions overlaps and preserves caller data", async () => {
		const knowledge = acquireFixtureKnowledgeFn();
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
		const { text } = await Effect.runPromise(knowledge.readFx(input));
		expect(text).toBe(
			[
				"## gameplay — lines 5–10 of 20",
				"",
				"5 | Hint: bag, inventory transport",
				"6 | ",
				"7 | The receiver transports the incoming Item.",
				"8 | ",
				"9 | ````js",
				"10 | const destination = { type: 'inventory', spaceUid: bagUid };",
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
		const knowledge = acquireFixtureKnowledgeFn(
			sources.map((source) =>
				source.topic === "patterns"
					? {
							...source,
							text: `# Unicode\n${"🐺".repeat(9000)}\n`,
						}
					: source,
			),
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
		const knowledge = acquireFixtureKnowledgeFn([
			...sources,
			{
				topic: "authoring-spaces",
				parent: "overview",
				description: "Space geometry",
				text: "# Space layout\n\n## Geometry\n\nHint: edit_space, mask, board dimensions, initial placements\n\nResize a Space and preserve its initial Items.\n",
			},
		]);
		const { text } = await Effect.runPromise(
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
		expect(text).toContain("gameplay — Engine > Portable containers");
		expect(text).toContain("Lines: 3–16");
		expect(text).toContain("patterns — Economy > Resource chains");
		expect(text).toContain("Lines: 3–5");
		expect(text).not.toContain("## gameplay — Engine > Example heading");
		const readArgs = /^Read: knowledge\((.+)\)$/m.exec(text)?.[1];
		if (readArgs === undefined) throw new Error("Missing knowledge Read call.");
		const { text: recipe } = await Effect.runPromise(
			knowledge.readFx(KnowledgeInputSchema.parse(JSON.parse(readArgs))),
		);
		expect(recipe).toContain("## gameplay — lines 3–16 of 20");
		expect(recipe).toContain("10 | const destination");
		expect(recipe).toContain("16 | **Pitfall:");
		const { text: typo } = await Effect.runPromise(
			knowledge.searchFx(
				searchInputFn([
					"contaners",
				]),
			),
		);
		expect(typo).toContain("Portable containers");
		const { text: task } = await Effect.runPromise(
			knowledge.searchFx(
				searchInputFn(
					[
						"Space layout mask board dimensions edit_space",
						"Space initial placements player spawn origin",
					],
					4,
				),
			),
		);
		expect(task).toContain("authoring-spaces — Space layout > Geometry");
		expect(task).toContain(
			'Read: knowledge({"excerpts":[{"topic":"authoring-spaces","startLine":3,"endLine":7}]})',
		);
	});

	it("omits whole search hits at the byte budget and reports omitted matches", async () => {
		const topic = Array.from(
			{
				length: 12,
			},
			(_, index) =>
				`## Container ${index} ${"🐺".repeat(150)}\n\nA portable container with a room.\n`,
		).join("\n");
		const knowledge = acquireFixtureKnowledgeFn(
			sources.map((source) =>
				source.topic === "gameplay"
					? {
							...source,
							text: topic,
						}
					: source,
			),
		);
		const { text, reads } = await Effect.runPromise(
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
		expect(text).toContain('Read: knowledge({"excerpts":');
		expect(reads.map(({ arguments: args }) => args)).toEqual(
			[
				...text.matchAll(/^Read: knowledge\((.+)\)$/gm),
			].map(([, args]) => JSON.parse(args)),
		);
	});
});
