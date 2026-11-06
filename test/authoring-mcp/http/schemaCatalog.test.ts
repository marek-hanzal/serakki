import { isMatching } from "ts-pattern";
import type { Client } from "@modelcontextprotocol/client";
import { Effect } from "effect";
import { afterEach, expect, it, vi } from "vitest";
import { z } from "zod";
import {
	cleanupMcpHarnesses,
	connectMcpClient,
	createMcpHarness,
} from "./support/createMcpHarness";

const registered: z.ZodType[] = [];
const registerFn = <Schema extends z.ZodType>(schema: Schema, id: string): Schema => {
	const result = schema.meta({
		id,
	});
	registered.push(result);
	return result;
};
const readFn = async (client: Client, resolveDepth: number) => {
	const result = await client.callTool({
		name: "schema",
		arguments: {
			format: "json",
			id: "catalog.Root",
			resolveDepth,
		},
	});
	expect(result.isError).not.toBe(true);
	const content = result.content[0];
	if (content?.type !== "text") throw new Error("Missing schema text.");
	return JSON.parse(content.text);
};

afterEach(async () => {
	await cleanupMcpHarnesses();
	for (const schema of registered) z.globalRegistry.remove(schema);
	registered.length = 0;
});

it("keeps one catalog across HTTP requests while a new listener captures its own registered graph", async () => {
	const leaf = registerFn(z.string().min(3), "catalog.Leaf");
	const root = registerFn(
		z.object({
			value: leaf,
		}),
		"catalog.Root",
	);
	const first = await createMcpHarness();
	await Effect.runPromise(first.ownership.startLocalFx);
	const firstClient = await connectMcpClient(first.port);
	const original = await readFn(firstClient, 0);
	expect(original.properties.value).toEqual({
		$ref: "catalog.Leaf",
	});

	// The catalog belongs to this listener, not mutable global state or a process-wide cache.
	z.globalRegistry.remove(root);
	z.globalRegistry.remove(leaf);
	const nextLeaf = registerFn(z.number().int().min(10), "catalog.Leaf");
	registerFn(
		z.object({
			value: nextLeaf,
		}),
		"catalog.Root",
	);
	const second = await createMcpHarness();
	await Effect.runPromise(second.ownership.startLocalFx);
	const secondClient = await connectMcpClient(second.port);
	expect((await readFn(secondClient, 2)).properties.value).toMatchObject({
		type: "integer",
		minimum: 10,
	});
	expect((await readFn(firstClient, 1)).properties.value).toMatchObject({
		type: "string",
		minLength: 3,
	});
	expect(await readFn(firstClient, 0)).toEqual(original);
	const reconnectedClient = await connectMcpClient(first.port);
	expect((await readFn(reconnectedClient, 2)).properties.value).toMatchObject({
		type: "string",
		minLength: 3,
	});

	// Suggestions must use the listener's pinned IDs, even when the global registry has the exact requested ID.
	registerFn(
		z.lazy(() => {
			throw new Error("Unexpected late schema generation.");
		}),
		"catalog.Leef",
	);
	const missing = await firstClient.callTool({
		name: "schema",
		arguments: {
			format: "json",
			id: "catalog.Leef",
		},
	});
	const navigation = missing.structuredContent;
	if (
		!isMatching(
			{
				reads: [
					{
						name: "schema",
						arguments: {
							id: "catalog.Leaf",
							format: "json",
						},
					},
				],
			},
			navigation,
		)
	)
		throw new Error("Missing the pinned schema suggestion.");
	expect(missing).toMatchObject({
		isError: true,
		content: [
			{
				type: "text",
				text: 'Studio operation failed: Schema "catalog.Leef" is not registered.\nDid you mean:\n- schema({"id":"catalog.Leaf","format":"json"})',
			},
		],
	});
	const suggested = await firstClient.callTool(navigation.reads[0]);
	expect(suggested.isError).not.toBe(true);
	expect(suggested.content[0]).toMatchObject({
		type: "text",
		text: expect.stringContaining('"minLength":3'),
	});
	expect((await readFn(firstClient, 2)).properties.value.minLength).toBe(3);
	expect((await readFn(secondClient, 1)).properties.value.minimum).toBe(10);
});

it("keeps named Item references small when another bundle registers the same schema graph", async () => {
	const ids = [
		"urn:serakki:schema:mcp:create-item-input",
		"ItemPatchSchema",
		"LineSchema",
		"InteractionSchema",
		"ConditionGroupSchema",
		"ConditionSchema",
		"InfluenceSchema",
		"DurationModValueSchema",
		"CounterModValueSchema",
		"ProductionSchema",
		"ProductionLineSchema",
	];
	const readSchemaFn = async (client: Client, id: string) => {
		const result = await client.callTool({
			name: "schema",
			arguments: {
				format: "json",
				id,
				resolveDepth: 0,
			},
		});
		expect(result.isError).not.toBe(true);
		const content = result.content[0];
		if (content?.type !== "text") throw new Error("Expected schema JSON text.");
		return content.text;
	};
	const before = await createMcpHarness();
	await Effect.runPromise(before.ownership.startLocalFx);
	const beforeClient = await connectMcpClient(before.port);
	const documents = new Map<string, string>();
	for (const id of ids) documents.set(id, await readSchemaFn(beforeClient, id));
	// Re-evaluation preserves the first bundle's tool inputs while replacing the shared named instances.
	vi.resetModules();
	await import("~/item-definition/schema/ItemSchema");
	const after = await createMcpHarness();
	await Effect.runPromise(after.ownership.startLocalFx);
	const afterClient = await connectMcpClient(after.port);
	for (const id of ids) expect(await readSchemaFn(afterClient, id)).toBe(documents.get(id));
	expect(
		JSON.parse(await readSchemaFn(afterClient, "urn:serakki:schema:mcp:create-item-input"))
			.properties.interactions.prefixItems[0],
	).toEqual({
		$ref: "InteractionSchema",
	});
	expect(
		JSON.parse(await readSchemaFn(afterClient, "LineSchema")).properties.outcome,
	).toMatchObject({
		$ref: "OutcomePlanSchema",
	});
});
