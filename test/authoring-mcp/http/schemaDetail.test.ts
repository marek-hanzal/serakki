import Ajv2020 from "ajv/dist/2020";
import { readLineAuthoringFn } from "./support/readLineAuthoringFn";
import { Effect } from "effect";
import {
	createLine,
	createSimpleItem,
} from "~test/game-config-validation/support/gameValidationTestSource";
import { afterEach, describe, expect, it } from "vitest";
import { z } from "zod";
import { ItemSchema } from "~/item-definition/schema/ItemSchema";

import {
	cleanupMcpHarnesses,
	connectMcpClient,
	createMcpHarness,
} from "./support/createMcpHarness";

afterEach(cleanupMcpHarnesses);

describe("editor MCP authoring schema registry", () => {
	it("serves the complete authoring schema graph by exact registry ID", async () => {
		const { ownership, port } = await createMcpHarness();
		await Effect.runPromise(ownership.startLocalFx);
		const client = await connectMcpClient(port);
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
			"urn:serakki:schema:mcp:create-template-input",
			"urn:serakki:schema:mcp:edit-template-input",
			"urn:serakki:schema:mcp:edit-template-cells-input",
			"urn:serakki:schema:mcp:create-item-input",
			"urn:serakki:schema:mcp:edit-item-input",
			"urn:serakki:schema:mcp:create-item-line-input",
			"urn:serakki:schema:mcp:replace-item-line-input",
			"urn:serakki:schema:mcp:delete-item-line-input",
			"urn:serakki:schema:mcp:edit-item-lines-input",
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
		const validateLine = ajv.getSchema(schemaUri("CompleteItemLineSchema"));
		const validateCreateLine = ajv.getSchema(schemaUri("McpCompleteItemLineSchema"));
		if (validateLine === undefined || validateCreateLine === undefined)
			throw new Error("Missing public line schema.");
		expect(schemasById.get("input.UnitsSchema")?.required).toEqual(
			expect.arrayContaining([
				"type",
				"query",
				"units",
			]),
		);
		expect(schemasById.get("input.UnitCostSchema")?.required).toEqual(
			expect.arrayContaining([
				"cost",
				"from",
			]),
		);
		const plainLine = readLineAuthoringFn(createLine({}));
		const lineWithoutWeight = {
			...plainLine,
			weight: undefined,
		};
		expect(validateLine(lineWithoutWeight), JSON.stringify(validateLine.errors)).toBe(true);
		expect(
			validateLine({
				...lineWithoutWeight,
				trigger: "clock-interval",
			}),
		).toBe(true);
		expect(
			validateLine({
				...lineWithoutWeight,
				trigger: "clock-interval",
				weight: 1,
			}),
		).toBe(true);
		expect(
			validateLine({
				...lineWithoutWeight,
				weight: 7,
			}),
		).toBe(true);

		const validateCreate = ajv.getSchema(schemaUri("urn:serakki:schema:mcp:create-item-input"));
		const validatePatch = ajv.getSchema(schemaUri("ItemPatchSchema"));
		const validateItem = ajv.getSchema(schemaUri("ItemSchema"));
		if (
			validateCreate === undefined ||
			validatePatch === undefined ||
			validateItem === undefined
		)
			throw new Error("Missing public item schema.");
		const lines = [
			createLine({
				outcome: [
					{
						weight: 1,
						rules: [],
						roll: [
							{
								type: "guaranteed",
								outcome: [
									{
										type: "space",
										space: 1,
										rules: [],
									},
									{
										type: "space",
										space: 2,
										rules: [],
									},
								],
							},
						],
					},
				],
			}),
		];
		const input = {
			title: "Portal",
			lines: lines.map(readLineAuthoringFn),
		};
		expect(validateCreate(input), JSON.stringify(validateCreate.errors)).toBe(true);
		const material = {
			type: "materials",
			query: {
				selector: {
					type: "item",
					itemUid: "water",
				},
				distance: "far",
			},
			mode: "reserve",
			quantity: {
				min: 1,
				max: 1,
			},
		};
		const withInput = (value: unknown) => ({
			...lineWithoutWeight,
			input: [
				value,
			],
		});
		for (const from of [
			"self",
			"target",
		]) {
			const inlineUnits = {
				...material,
				units: {
					cost: 1,
					from,
				},
			};
			expect(
				validateCreate({
					title: "Invalid inline payer",
					lines: [
						withInput(inlineUnits),
					],
				}),
			).toBe(false);
			expect(validateCreateLine(withInput(inlineUnits))).toBe(false);
			expect(
				validatePatch({
					lines: [
						{
							...lines[0],
							input: [
								inlineUnits,
							],
						},
					],
				}),
			).toBe(from === "self");
			expect(validateLine(withInput(inlineUnits))).toBe(from === "self");
		}
		for (const valid of [
			material,
			{
				type: "units",
				query: {
					selector: {
						type: "item",
						itemUid: "water",
					},
					distance: "self",
				},
				units: {
					cost: 1,
					from: "self",
				},
			},
			{
				type: "units",
				query: {
					selector: {
						type: "item",
						itemUid: "water",
					},
					distance: "close",
				},
				units: {
					cost: 1,
					from: "target",
				},
			},
		]) {
			expect(
				validateCreate({
					title: "Valid payer",
					lines: [
						withInput(valid),
					],
				}),
				JSON.stringify(validateCreate.errors),
			).toBe(true);
			expect(validateLine(withInput(valid)), JSON.stringify(validateLine.errors)).toBe(true);
		}
		for (const invalid of [
			{
				type: "units",
				query: material.query,
			},
			{
				type: "units",
				query: material.query,
				units: {
					cost: 1,
				},
			},
			{
				type: "units",
				query: material.query,
				units: {
					from: "target",
				},
			},
		]) {
			expect(
				validateCreate({
					title: "Incomplete payment",
					lines: [
						withInput(invalid),
					],
				}),
			).toBe(false);
			expect(validateCreateLine(withInput(invalid))).toBe(false);
			expect(
				validatePatch({
					lines: [
						{
							...lines[0],
							input: [
								invalid,
							],
						},
					],
				}),
			).toBe(false);
			expect(validateLine(withInput(invalid))).toBe(false);
		}
		expect(
			validateCreate({
				title: "Unknown line field",
				lines: [
					{
						...lineWithoutWeight,
						clock: true,
					},
				],
			}),
		).toBe(false);
		expect(
			validatePatch({
				lines: [
					{
						...lines[0],
						clock: true,
					},
				],
			}),
		).toBe(false);
		expect(
			validateCreate({
				title: "Manual by default",
				lines: [
					{
						...lineWithoutWeight,
						trigger: undefined,
					},
				],
			}),
		).toBe(true);
		for (const line of [
			{
				...lineWithoutWeight,
				trigger: "item-termination",
				terminationCause: undefined,
			},
			{
				...lineWithoutWeight,
				trigger: "manual",
				terminationCause: "expired",
			},
		]) {
			expect(validateLine(line)).toBe(false);
			expect(
				validateCreate({
					title: "Invalid cause",
					lines: [
						line,
					],
				}),
			).toBe(false);
		}
		expect(
			validateLine({
				...lineWithoutWeight,
				trigger: "item-termination",
				terminationCause: "expired",
			}),
		).toBe(true);
		expect(
			validatePatch({
				lines,
			}),
			JSON.stringify(validatePatch.errors),
		).toBe(true);

		// Only receiver-owned Space merges are unique; ordered Space outcomes may repeat.
		for (const count of [
			0,
			1,
			2,
		]) {
			const merge = [
				{
					action: "use",
					effect: "keep",
					target: {
						type: "item",
						itemUid: "tree",
					},
				},
				...Array.from(
					{
						length: count,
					},
					(_, space) => ({
						action: "space",
						effect: "keep",
						space,
					}),
				),
			];
			const accepted = count <= 1;
			const item = {
				...createSimpleItem("portal"),
				lines,
				merge,
			};
			expect(
				validateCreate({
					...input,
					merge,
				}),
			).toBe(accepted);
			expect(
				validatePatch({
					lines,
					merge,
				}),
			).toBe(accepted);
			expect(validateItem(item)).toBe(accepted);
			expect(ItemSchema.safeParse(item).success).toBe(accepted);
		}

		// The advertised Common graph must reject schedules that canonical saves reject.
		const scheduled = {
			title: "Timer",
			interval: {
				intervalMs: 1000,
			},
			lines: [
				readLineAuthoringFn(createLine({})),
			],
		};
		expect(validateCreate(scheduled), JSON.stringify(validateCreate.errors)).toBe(true);
		expect(
			validatePatch({
				interval: null,
				lines: [],
			}),
			JSON.stringify(validatePatch.errors),
		).toBe(true);

		expect(
			validateCreate({
				...scheduled,
				lifetime: {
					enable: true,
					rules: [],
					durationMs: 2000,
				},
				lines: [],
			}),
			JSON.stringify(validateCreate.errors),
		).toBe(true);
		expect(
			validateCreate({
				...scheduled,
				interval: {},
				lines: [],
			}),
		).toBe(false);

		const wrongCase = await client.callTool({
			name: "schema",
			arguments: {
				format: "json",
				id: "lineschema",
			},
		});
		expect(wrongCase).toMatchObject({
			isError: true,
			content: [
				{
					text: 'Editor operation failed: Schema "lineschema" is not registered.',
				},
			],
		});
	});
});
