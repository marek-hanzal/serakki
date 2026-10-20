import Ajv2020 from "ajv/dist/2020";
import { Effect } from "effect";
import { expect, it } from "vitest";
import { z } from "zod";
import { CompleteItemLineSchema } from "~/authoring-mcp/schema/CompleteItemLineSchema";
import { CreateItemInputSchema } from "~/authoring-mcp/schema/CreateItemInputSchema";
import { McpCompleteItemLineSchema } from "~/authoring-mcp/schema/McpCompleteItemLineSchema";
import { McpLineAuthoringSchema } from "~/authoring-mcp/schema/McpLineAuthoringSchema";
import { readSchemaDetailTextFx } from "~/authoring-mcp/fx/readSchemaDetailTextFx";
import { ItemSchema } from "~/item-definition/schema/ItemSchema";
import { LineAuthoringSchema } from "~/production-line/schema/LineAuthoringSchema";
import { LineSchema } from "~/production-line/schema/LineSchema";

const readValidatorFn = (id: string) => {
	const schemas = z.toJSONSchema(z.globalRegistry, {
		io: "input",
		target: "draft-2020-12",
		reused: "inline",
		unrepresentable: "any",
	}).schemas;
	const ajv = new Ajv2020({
		strict: false,
	});
	// MCP references are registry identifiers, not URI-relative paths. Give AJV
	// absolute addresses for that same graph without changing its constraints.
	const uriFn = (key: string) => `https://schema.serakki.test/${encodeURIComponent(key)}`;
	const documentFn = (value: unknown) =>
		JSON.parse(
			JSON.stringify(value, (key, child) =>
				(key === "$id" || key === "$ref") &&
				typeof child === "string" &&
				!child.startsWith("#")
					? uriFn(child)
					: child,
			),
		);
	for (const [key, schema] of Object.entries(schemas))
		if (key !== id) ajv.addSchema(documentFn(schema), uriFn(key));
	return ajv.compile(documentFn(JSON.parse(Effect.runSync(readSchemaDetailTextFx(schemas, id)))));
};

it("advertises Default/trigger and termination constraints through canonical and MCP line authoring schemas", () => {
	const base = {
		title: "Work",
		runtimeMs: 100,
		input: [],
		rules: [],
		show: true,
		enable: true,
	};
	for (const schema of [
		LineSchema,
		LineAuthoringSchema,
		CompleteItemLineSchema,
		McpLineAuthoringSchema,
		McpCompleteItemLineSchema,
	]) {
		const validate = readValidatorFn(schema.meta()!.id!);
		for (const fields of [
			{
				default: true,
			},
			{
				default: true,
				trigger: "manual",
			},
			{
				default: true,
				trigger: "clock-interval",
			},
			{
				default: false,
				trigger: "clock-interval",
			},
			{
				default: false,
				trigger: "item-termination",
				terminationCause: "expired",
			},
			{
				default: true,
				trigger: "item-termination",
				terminationCause: "expired",
			},
			{
				default: false,
				trigger: "item-termination",
			},
			{
				default: false,
				trigger: "manual",
				terminationCause: "depleted",
			},
		]) {
			const authored = {
				...base,
				...fields,
			};
			const canonical = {
				...authored,
				uid: "line:work",
			};
			expect(
				validate(schema === LineSchema ? canonical : authored),
				`${schema.meta()!.id}: ${JSON.stringify(fields)}`,
			).toBe(LineSchema.safeParse(canonical).success);
		}
	}
});

it("advertises Interval dependency for both canonical Item and create_item input without making it globally required", () => {
	const item = {
		title: "Owner",
		artwork: {
			scale: 1,
			default: [
				"artwork:owner",
			],
		},
	};
	for (const schema of [
		ItemSchema,
		CreateItemInputSchema,
	]) {
		const validate = readValidatorFn(schema.meta()!.id!);
		for (const fields of [
			{},
			{
				lines: [],
			},
			{
				lines: [
					{
						title: "Manual",
						runtimeMs: 100,
						input: [],
						rules: [],
					},
				],
			},
			{
				lines: [
					{
						title: "Pulse",
						trigger: "clock-interval",
						runtimeMs: 100,
						input: [],
						rules: [],
					},
				],
			},
			{
				interval: {
					intervalMs: 100,
				},
				lines: [
					{
						title: "Pulse",
						trigger: "clock-interval",
						runtimeMs: 100,
						input: [],
						rules: [],
					},
				],
			},
		]) {
			const authored = {
				...item,
				...fields,
			};
			const canonical = {
				...authored,
				uid: "owner",
				...(fields.lines === undefined
					? {}
					: {
							lines: fields.lines.map((line) => ({
								...line,
								uid: "line:work",
							})),
						}),
			};
			expect(
				validate(schema === ItemSchema ? canonical : authored),
				`${schema.meta()!.id}: ${JSON.stringify(fields)}`,
			).toBe(ItemSchema.safeParse(canonical).success);
		}
	}
});
