import type { Client } from "@modelcontextprotocol/client";
import Ajv2020 from "ajv/dist/2020";
import { Effect } from "effect";
import { createLine } from "~test/game-config-validation/support/gameValidationTestSource";
import { afterEach, describe, expect, it } from "vitest";
import { z } from "zod";

import {
	cleanupMcpHarnesses,
	connectMcpClient,
	createMcpHarness,
} from "./support/createMcpHarness";

afterEach(cleanupMcpHarnesses);

const expectCompilableToolInputs = async (client: Client) => {
	let page = await client.listTools();
	expect(page.tools.length).toBeGreaterThan(0);
	for (;;) {
		for (const { name, inputSchema } of page.tools) {
			// Tool inputs are standalone documents and may reuse the same schema ID.
			const ajv = new Ajv2020({
				strict: false,
				validateFormats: false,
			});
			expect(() => ajv.compile(inputSchema), name).not.toThrow();
		}
		if (page.nextCursor === undefined) break;
		page = await client.listTools({
			cursor: page.nextCursor,
		});
	}
};

describe("Studio MCP authoring schema registry", () => {
	it("publishes compilable tool inputs and serves the authoring schema graph by exact ID", async () => {
		const { ownership, port } = await createMcpHarness();
		await Effect.runPromise(ownership.startLocalFx);
		const client = await connectMcpClient(port);
		await expectCompilableToolInputs(client);
		const schemasById = new Map<string, Record<string, unknown>>();
		const readSchemaDetail = async (id: string) => {
			const cached = schemasById.get(id);
			if (cached !== undefined) return cached;
			const result = await client.callTool({
				name: "schema",
				arguments: {
					format: "json",
					id,
				},
			});
			expect(result.isError, id).not.toBe(true);
			const content = result.content[0];
			if (content?.type !== "text") throw new Error(`Missing schema detail for ${id}.`);
			const schema = z.record(z.string(), z.unknown()).parse(JSON.parse(content.text));
			schemasById.set(id, schema);
			return schema;
		};

		const roots = [
			"ItemSchema",
			"urn:serakki:schema:mcp:create-atmosphere-input",
			"urn:serakki:schema:mcp:edit-atmosphere-input",
			"urn:serakki:schema:mcp:edit-material-input",
			"urn:serakki:schema:mcp:create-space-input",
			"urn:serakki:schema:mcp:edit-space-input",
			"urn:serakki:schema:mcp:edit-space-cells-input",
			"urn:serakki:schema:mcp:create-item-input",
			"urn:serakki:schema:mcp:edit-item-input",
			"urn:serakki:schema:mcp:edit-item-sections-input",
			"urn:serakki:schema:mcp:edit-project-input",
		];
		const pending = [
			...roots,
		];
		const visited = new Set<string>();
		while (pending.length > 0) {
			const id = pending.shift();
			if (id === undefined || visited.has(id)) continue;
			visited.add(id);
			const stack: unknown[] = [
				await readSchemaDetail(id),
			];
			while (stack.length > 0) {
				const value = stack.pop();
				if (Array.isArray(value)) {
					stack.push(...value);
					continue;
				}
				if (typeof value !== "object" || value === null) continue;
				const entries = Object.entries(value);
				expect(entries.length, `${id} contains an opaque schema`).toBeGreaterThan(0);
				for (const [key, child] of entries) {
					// `not: {}` is the explicit never schema, not an opaque conversion hole.
					if (
						// biome-ignore lint/plugin/review-long-condition: Only an empty object under not denotes the explicit never schema; other values still need inspection.
						key === "not" &&
						typeof child === "object" &&
						child !== null &&
						!Array.isArray(child) &&
						Object.keys(child).length === 0
					)
						continue;
					if (key === "$ref" && typeof child === "string") pending.push(child);
					else stack.push(child);
				}
			}
		}

		// MCP clients validate this exported graph before sending canonical authoring writes.
		const ajv = new Ajv2020({
			strict: false,
		});
		const schemaUri = (id: string) => `https://schema.serakki.test/${encodeURIComponent(id)}`;
		// MCP refs are exact registry IDs; give Ajv absolute addresses for that same graph.
		for (const [id, schema] of schemasById)
			ajv.addSchema(
				JSON.parse(
					JSON.stringify(schema, (key, value) =>
						(key === "$id" || key === "$ref") && typeof value === "string"
							? schemaUri(value)
							: value,
					),
				),
				schemaUri(id),
			);
		for (const id of roots) expect(ajv.getSchema(schemaUri(id)), id).toBeDefined();
		const validateCreate = ajv.getSchema(schemaUri("urn:serakki:schema:mcp:create-item-input"));
		if (validateCreate === undefined) throw new Error("Missing create Item schema.");
		const input = {
			token: "test-token",
			title: "Portal",
			interval: {
				intervalMs: 100,
				lines: [
					{
						weight: 1,
						...createLine({
							uid: "line:new-portal",
						}),
					},
				],
			},
		};
		expect(validateCreate(input), JSON.stringify(validateCreate.errors)).toBe(true);
		expect(
			validateCreate({
				...input,
				unknownField: true,
			}),
		).toBe(false);
	});
});
