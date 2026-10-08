import { Buffer } from "node:buffer";
import { Effect } from "effect";
import { afterEach, expect, it } from "vitest";
import { z } from "zod";
import { readSchemaDetailTextFx } from "~/authoring-mcp/tool/readSchemaDetailTextFx";
import {
	cleanupMcpHarnesses,
	connectMcpClient,
	createMcpHarness,
} from "./support/createMcpHarness";

afterEach(cleanupMcpHarnesses);

it("preserves admission constraints and distinguishes local required fields from conditional requirements", () => {
	const catalog = {
		Root: {
			type: "object",
			properties: {
				value: {
					$ref: "Leaf",
					maxLength: 4,
				},
				mode: {
					enum: [
						"manual",
						"terminal",
					],
					default: "manual",
				},
				cause: {
					oneOf: [
						{
							const: "expired",
						},
						{
							const: null,
						},
					],
				},
				blocked: false,
				anything: true,
			},
			required: [
				"value",
			],
			additionalProperties: false,
			allOf: [
				{
					if: {
						properties: {
							mode: {
								const: "terminal",
							},
						},
					},
					then: {
						required: [
							"cause",
						],
					},
					else: {
						not: {
							required: [
								"cause",
							],
						},
					},
				},
			],
			"x-serakki-canonical-validation": [
				"named-owner-check",
			],
			examples: [
				{
					$ref: "Leaf",
					required: [
						"literal-only",
					],
				},
			],
		},
		Leaf: {
			type: "string",
			minLength: 3,
		},
	};
	const output = Effect.runSync(readSchemaDetailTextFx(catalog, "Root", 1, "", "text"));
	for (const preserved of [
		'"value" (required)',
		'"mode" (optional locally)',
		'"cause" (optional locally)',
		"maxLength=4",
		"minLength=3",
		'enum=["manual","terminal"]',
		'default="manual"',
		"additionalProperties=false",
		"allOf:",
		"if:",
		'then: required=["cause"]',
		"else:",
		'not: required=["cause"]',
		"oneOf:",
		"const=null",
		"false (rejects every value)",
		"true (accepts any value)",
		'x-serakki-canonical-validation=["named-owner-check"]',
		'examples=[{"$ref":"Leaf","required":["literal-only"]}]',
	])
		expect(output).toContain(preserved);
	const annotation = Effect.runSync(
		readSchemaDetailTextFx(catalog, "Root", 2, "/examples/0", "text"),
	);
	expect(annotation).toContain('root: {"$ref":"Leaf","required":["literal-only"]}');
	expect(annotation).not.toContain("minLength");
	const map = Effect.runSync(readSchemaDetailTextFx(catalog, "Root", 1, "/properties", "text"));
	expect(map).toContain("minLength=3");
	expect(map).not.toContain("(optional locally)");
	expect(map).not.toContain("(required)");
});

it("rejects oversized overviews without truncation even when the source JSON fits", () => {
	const catalog = {
		Root: {
			properties: Object.fromEntries(
				Array.from(
					{
						length: 2500,
					},
					(_, index) => [
						`p${index}`,
						{},
					],
				),
			),
		},
	};
	const json = Effect.runSync(readSchemaDetailTextFx(catalog, "Root"));
	expect(Buffer.byteLength(json, "utf8")).toBeLessThan(64 * 1024);
	expect(() => Effect.runSync(readSchemaDetailTextFx(catalog, "Root", 0, "", "text"))).toThrow(
		"Schema overview exceeds 64 KiB",
	);
	expect(
		Effect.runSync(readSchemaDetailTextFx(catalog, "Root", 0, "/properties/p0", "text")),
	).toContain("root: schema");
});

it("wires the text tool to the same catalog, Pointer selection and bounded reference expansion without a project", async () => {
	const leaf = z.string().min(3).meta({
		id: "overview.HttpLeaf",
	});
	const root = z
		.object({
			value: leaf,
		})
		.meta({
			id: "overview.HttpRoot",
		});
	try {
		const { ownership, port } = await createMcpHarness();
		await Effect.runPromise(ownership.startLocalFx);
		const client = await connectMcpClient(port);
		const readFn = (arguments_: Record<string, unknown>) =>
			client.callTool({
				name: "schema",
				arguments: {
					id: "overview.HttpRoot",
					format: "text",
					...arguments_,
				},
			});
		const full = await readFn({});
		expect(full.isError).not.toBe(true);
		expect(full.content).toEqual(
			expect.arrayContaining([
				expect.objectContaining({
					type: "text",
					text: expect.stringContaining('$ref="overview.HttpLeaf"'),
				}),
			]),
		);
		const selected = await readFn({
			pointer: "/properties/value",
			resolveDepth: 1,
		});
		expect(selected.isError).not.toBe(true);
		expect(selected.content).toEqual(
			expect.arrayContaining([
				expect.objectContaining({
					type: "text",
					text: expect.stringContaining("root: string; minLength=3"),
				}),
			]),
		);
		const json = await readFn({
			format: "json",
			pointer: "/properties/value",
			resolveDepth: 1,
		});
		expect(json.isError).not.toBe(true);
		const jsonContent = json.content[0];
		if (jsonContent?.type !== "text") throw new Error("Missing schema JSON.");
		expect(JSON.parse(jsonContent.text)).toMatchObject({
			type: "string",
			minLength: 3,
		});
		expect(
			(
				await readFn({
					format: undefined,
				})
			).isError,
		).toBe(true);
		expect(
			(
				await readFn({
					pointer: "/properties/missing",
				})
			).isError,
		).toBe(true);
		expect(
			(
				await readFn({
					resolveDepth: 3,
				})
			).isError,
		).toBe(true);
	} finally {
		z.globalRegistry.remove(root);
		z.globalRegistry.remove(leaf);
	}
});
