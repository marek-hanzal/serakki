import { Client } from "@modelcontextprotocol/client";
import {
	InMemoryTransport,
	McpServer,
	type StandardSchemaWithJSON,
} from "@modelcontextprotocol/server";
import { expect, expectTypeOf, it, vi } from "vitest";
import { Effect } from "effect";
import { z } from "zod";
import { createCatalogInputSchemaFx } from "~/authoring-mcp/fx/createCatalogInputSchemaFx";

it("keeps canonical admission and literal payloads when publishing compact input documentation", async () => {
	const canonical = z
		.object({
			amount: z
				.number()
				.int()
				.min(0)
				.max(9)
				.default(3)
				.meta({
					title: "Amount",
					description: "Long field guidance",
					examples: [
						1,
					],
				}),
			payload: z
				.object({
					title: z.string().describe("The authored title"),
					description: z.string().describe("The authored description"),
					examples: z.array(z.string()),
				})
				.default({
					title: "literal title",
					description: "literal description",
					examples: [
						"literal",
					],
				}),
		})
		.strict()
		.refine(({ amount }) => amount !== 4, {
			message: "Canonical refinement rejection",
		})
		.meta({
			$id: "urn:test:catalog-input",
			title: "Canonical input",
			description: "Root identity guidance",
			examples: [
				{
					amount: 1,
				},
			],
			"x-serakki-canonical-validation": [
				"Amount cannot equal four.",
			],
		});
	const catalog = Effect.runSync(createCatalogInputSchemaFx(canonical));
	expectTypeOf<StandardSchemaWithJSON.InferInput<typeof catalog>>().toEqualTypeOf<
		z.input<typeof canonical>
	>();
	expectTypeOf<StandardSchemaWithJSON.InferOutput<typeof catalog>>().toEqualTypeOf<
		z.output<typeof canonical>
	>();
	expect(
		catalog["~standard"].validate({
			amount: 1,
		}),
	).toEqual(
		canonical["~standard"].validate({
			amount: 1,
		}),
	);
	expect(catalog["~standard"].jsonSchema.output).toBe(canonical["~standard"].jsonSchema.output);

	const server = new McpServer({
		name: "catalog-projection",
		version: "1",
	});
	server.registerTool(
		"probe",
		{
			inputSchema: catalog,
		},
		async (input) => {
			expectTypeOf(input).toEqualTypeOf<z.output<typeof canonical>>();
			return {
				content: [
					{
						type: "text",
						text: JSON.stringify(input),
					},
				],
			};
		},
	);
	const client = new Client({
		name: "catalog-client",
		version: "1",
	});
	const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
	try {
		await server.connect(serverTransport);
		await client.connect(clientTransport);
		const { tools } = await client.listTools();
		expect(tools[0]?.inputSchema).toEqual({
			type: "object",
			properties: {
				amount: {
					type: "integer",
					minimum: 0,
					maximum: 9,
					default: 3,
				},
				payload: {
					type: "object",
					properties: {
						title: {
							type: "string",
						},
						description: {
							type: "string",
						},
						examples: {
							type: "array",
							items: {
								type: "string",
							},
						},
					},
					required: [
						"title",
						"description",
						"examples",
					],
					default: {
						title: "literal title",
						description: "literal description",
						examples: [
							"literal",
						],
					},
				},
			},
			additionalProperties: false,
			$schema: "https://json-schema.org/draft/2020-12/schema",
			$id: "urn:test:catalog-input",
			title: "Canonical input",
			description: "Root identity guidance",
			"x-serakki-canonical-validation": [
				"Amount cannot equal four.",
			],
		});
		expect(
			canonical["~standard"].jsonSchema.input({
				target: "draft-2020-12",
			}),
		).toMatchObject({
			examples: [
				{
					amount: 1,
				},
			],
			properties: {
				amount: {
					title: "Amount",
					description: "Long field guidance",
					examples: [
						1,
					],
				},
			},
		});
		expect(
			await client.callTool({
				name: "probe",
				arguments: {},
			}),
		).toMatchObject({
			content: [
				{
					type: "text",
					text: JSON.stringify({
						amount: 3,
						payload: {
							title: "literal title",
							description: "literal description",
							examples: [
								"literal",
							],
						},
					}),
				},
			],
		});
		expect(
			await client.callTool({
				name: "probe",
				arguments: {
					amount: 4,
				},
			}),
		).toMatchObject({
			isError: true,
			content: [
				{
					type: "text",
					text: expect.stringContaining("Canonical refinement rejection"),
				},
			],
		});
	} finally {
		await client.close();
		await server.close();
	}
});

it("does not touch the canonical schema until catalog preparation executes", () => {
	const canonical = z.object({
		value: z.string(),
	});
	const readStandardFn = vi.spyOn(canonical, "~standard", "get");
	const prepare = createCatalogInputSchemaFx(canonical);
	expect(readStandardFn).not.toHaveBeenCalled();
	const catalog = Effect.runSync(prepare);
	expect(readStandardFn).toHaveBeenCalled();
	expect(
		catalog["~standard"].validate({
			value: "example",
		}),
	).toEqual({
		value: {
			value: "example",
		},
	});
});
