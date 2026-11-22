import { Effect } from "effect";
import { expect, it, vi } from "vitest";
import { readKnowledgeFx } from "~studio/authoring-mcp/fx/readKnowledgeFx";
import { KnowledgeInputSchema } from "~studio/authoring-mcp/schema/KnowledgeInputSchema";

const board = vi.hoisted(() =>
	[
		"# Board",
		"",
		"## Admission",
		"",
		"Open it.",
		"",
		"### Drafts",
		"",
		"Save first.",
		"",
		"```md",
		"## Not a heading",
		"```",
		"",
		"## Screenshots",
		"",
		"Capture.",
		"",
		"# Cookbook",
		"",
		"## Spawn",
		"",
		"Spawn it.",
		"",
	].join("\n"),
);

vi.mock("~studio/authoring-mcp/constant/KnowledgeCatalog", () => ({
	KnowledgeCatalog: [
		{
			topic: "overview",
			text: "# Start\n\nRead topics.\n",
		},
		{
			topic: "board",
			description: "Live Board.",
			text: board,
		},
	],
}));

const readFn = (input: unknown) =>
	Effect.runPromise(readKnowledgeFx(KnowledgeInputSchema.parse(input)));

it("indexes every topic's sections in the overview and reads a topic or one section", async () => {
	expect(await readFn({})).toBe(
		[
			"# Start",
			"",
			"Read topics.",
			"",
			"## Topics",
			"",
			'Read a topic with `knowledge({ topic })` and one of its sections with `knowledge({ topic, section })`; section is a heading title, or nested headings joined by " > ".',
			"",
			"- `board`: Live Board. Under `Board`: Admission; Screenshots. Under `Cookbook`: Spawn.",
			"",
		].join("\n"),
	);
	expect(
		await readFn({
			topic: "board",
		}),
	).toBe(board);
	expect(
		await readFn({
			topic: "board",
			section: "admission",
		}),
	).toBe(
		"## Admission\n\nOpen it.\n\n### Drafts\n\nSave first.\n\n```md\n## Not a heading\n```\n",
	);
	expect(
		await readFn({
			topic: "board",
			section: "Cookbook > Spawn",
		}),
	).toBe("## Spawn\n\nSpawn it.\n");
	expect(
		await readFn({
			topic: "board",
			section: "Board > Admission > drafts",
		}),
	).toBe("### Drafts\n\nSave first.\n\n```md\n## Not a heading\n```\n");
});

it("lists the topic's headings for an unknown section", async () => {
	await expect(
		readFn({
			topic: "board",
			section: "Screenshots > Drafts",
		}),
	).rejects.toThrow(
		'Topic "board" has no section "Screenshots > Drafts". Pass a heading title, or nested headings joined by " > ". Headings: # Board; ## Admission; ### Drafts; ## Screenshots; # Cookbook; ## Spawn.',
	);
});
