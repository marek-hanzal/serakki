import Ajv2020 from "ajv/dist/2020";
import { Effect } from "effect";
import { afterEach, expect, it } from "vitest";
import { z } from "zod";

import { MusicSchema } from "~/game-config/schema/MusicSchema";
import { StartSchema } from "~/game-start/schema/StartSchema";
import { QuantitySchema } from "~/item-definition/schema/QuantitySchema";
import { RangeSchema } from "~/production-condition/schema/RangeSchema";
import { IdSchema } from "~/game-value/schema/IdSchema";
import { ItemOutcomeSchema } from "~/outcome/schema/ItemOutcomeSchema";
import { OutcomeSchema } from "~/outcome/schema/OutcomeSchema";
import { GameProjectJsonSchema } from "~/game-config-source/schema/GameProjectJsonSchema";
import { editorTestPayload } from "~test/project-authoring/support/editorTestPayload";
import {
	cleanupMcpHarnesses,
	connectMcpClient,
	createMcpHarness,
	jsonToolInputFn,
} from "./support/createMcpHarness";

afterEach(cleanupMcpHarnesses);

const openSchemaFn = async (id: string) => {
	const { ownership, port, repository } = await createMcpHarness();
	await Effect.runPromise(ownership.startLocalFx);
	const client = await connectMcpClient(port);
	const result = await client.callTool({
		name: "schema",
		arguments: {
			format: "json",
			id,
			resolveDepth: 2,
		},
	});
	expect(result.isError).not.toBe(true);
	const content = result.content[0];
	if (content?.type !== "text") throw new Error("Missing Config schema JSON.");
	const schema = z.record(z.string(), z.unknown()).parse(JSON.parse(content.text));
	return {
		client,
		schema,
		ownership,
		repository,
	};
};

it("publishes position admission consistently for portable Item outcomes and MCP authoring input", async () => {
	const { schema } = await openSchemaFn("ItemOutcomeSchema");
	const portableAjv = new Ajv2020({
		strict: false,
	}).addSchema(GameProjectJsonSchema);
	const validatePortable = portableAjv.compile({
		$ref: `${GameProjectJsonSchema.$id}#/$defs/ItemOutcomeSchema`,
	});
	const mcpAjv = new Ajv2020({
		strict: false,
	}).addSchema(GameProjectJsonSchema);
	// Expanded MCP schemas retain named leaves; the portable bundle owns the same contracts.
	for (const id of Object.keys(GameProjectJsonSchema.$defs ?? {}))
		if (id !== "ItemOutcomeSchema")
			mcpAjv.addSchema(
				{
					$ref: `${GameProjectJsonSchema.$id}#/$defs/${id}`,
				},
				id,
			);
	const validateMcp = mcpAjv.compile(schema);
	const base = {
		type: "item",
		itemUid: "water",
		quantity: {
			min: 1,
			max: 1,
		},
		rules: [],
	};
	for (const { authored, accepted } of [
		{
			authored: {},
			accepted: true,
		},
		{
			authored: {
				space: 0,
				placement: "drop",
			},
			accepted: true,
		},
		{
			authored: {
				space: 0,
				position: {
					x: 1,
					y: 1,
				},
				placement: "drop",
			},
			accepted: true,
		},
		{
			authored: {
				space: 0,
				position: {
					x: 0,
					y: 0,
				},
			},
			accepted: true,
		},
		{
			authored: {
				position: {
					x: 1,
					y: 1,
				},
				placement: "drop",
			},
			accepted: false,
		},
		{
			authored: {
				space: 0,
				position: {
					x: 1,
					y: 1,
				},
				placement: "random",
			},
			accepted: false,
		},
		{
			authored: {
				placement: "random",
			},
			accepted: true,
		},
		{
			authored: {
				space: 0,
				placement: "random",
			},
			accepted: true,
		},
		{
			authored: {
				space: 0,
				position: {
					x: 1,
				},
			},
			accepted: false,
		},
		{
			authored: {
				space: 0,
				position: null,
			},
			accepted: false,
		},
		{
			authored: {
				unexpected: true,
			},
			accepted: false,
		},
	]) {
		const input = {
			...base,
			...authored,
		};
		const canonical = ItemOutcomeSchema.safeParse(input);
		expect(canonical.success, JSON.stringify(input)).toBe(accepted);
		expect(OutcomeSchema.safeParse(input).success, JSON.stringify(input)).toBe(accepted);
		expect(validateMcp(input), JSON.stringify(validateMcp.errors)).toBe(accepted);
		// The portable bundle describes canonical output, including resolved placement defaults.
		const output = {
			...base,
			placement: "drop",
			...authored,
		};
		expect(validatePortable(output), JSON.stringify(validatePortable.errors)).toBe(accepted);
		if (canonical.success) expect(canonical.data).toEqual(output);
	}
});

it("publishes scalar playlist uniqueness and rejects duplicate Music before project publication", async () => {
	const { client, schema, ownership, repository } = await openSchemaFn("music.MusicSchema");
	const validate = new Ajv2020({
		strict: false,
	}).compile(schema);
	for (const playlist of [
		[
			"track",
			"other",
		],
		[
			"track",
			"track",
		],
	]) {
		const input = {
			playlist,
		};
		expect(validate(input), JSON.stringify(validate.errors)).toBe(
			MusicSchema.safeParse(input).success,
		);
	}
	const project = await Effect.runPromise(
		repository.createProjectFx({
			...editorTestPayload,
			version: {
				major: 1,
				minor: 0,
			},
		}),
	);
	ownership.setProjectContextFn(project.projectId);
	const before = await Effect.runPromise(repository.readProjectFx(project.projectId));
	const result = await client.callTool({
		name: "edit_project",
		arguments: jsonToolInputFn({
			revision: project.revision,
			patch: {
				music: {
					playlist: [
						"track",
						"track",
					],
				},
			},
		}),
	});
	expect(result.isError).toBe(true);
	expect(JSON.stringify(result.content)).toContain("Music playlist resource IDs must be unique.");
	expect(await Effect.runPromise(repository.readProjectFx(project.projectId))).toEqual(before);
});

it.each([
	{
		id: "StartSchema",
		canonical: StartSchema,
		annotations: {
			properties: {
				spaces: {
					"x-serakki-canonical-validation": [
						"unique-initial-spaces",
					],
				},
			},
		},
		valid: {
			currentSpace: 0,
			spaces: [
				{
					space: 0,
					templateUid: "a",
				},
				{
					space: 1,
					templateUid: "b",
				},
			],
		},
		invalid: {
			currentSpace: 0,
			spaces: [
				{
					space: 0,
					templateUid: "a",
				},
				{
					space: 0,
					templateUid: "b",
				},
			],
		},
	},
	{
		id: "when.RangeSchema",
		canonical: RangeSchema,
		annotations: {
			"x-serakki-canonical-validation": [
				"count-range-bound-ordering",
			],
		},
		valid: {
			type: "range",
			query: {
				selector: {
					type: "item",
					itemUid: "water",
				},
				distance: "far",
			},
			min: 1,
			max: 2,
		},
		invalid: {
			type: "range",
			query: {
				selector: {
					type: "item",
					itemUid: "water",
				},
				distance: "far",
			},
			min: 2,
			max: 1,
		},
	},
	{
		id: "QuantitySchema",
		canonical: QuantitySchema,
		annotations: {
			"x-serakki-canonical-validation": [
				"quantity-bound-ordering",
			],
		},
		valid: {
			min: 1,
			max: 2,
		},
		invalid: {
			min: 2,
			max: 1,
		},
	},
])(
	"marks $id admission omitted by standard JSON Schema while retaining canonical rejection",
	async ({ id, canonical, annotations, valid, invalid }) => {
		const { schema } = await openSchemaFn(id);
		expect(schema).toMatchObject(annotations);
		const validate = new Ajv2020({
			strict: false,
		})
			.addSchema(z.toJSONSchema(IdSchema), "IdSchema")
			.compile(schema);
		// Standard JSON Schema cannot compare siblings or project uniqueness by a field.
		expect(validate(valid), JSON.stringify(validate.errors)).toBe(true);
		expect(validate(invalid), JSON.stringify(validate.errors)).toBe(true);
		expect(canonical.safeParse(valid).success).toBe(true);
		expect(canonical.safeParse(invalid).success).toBe(false);
	},
);

it("publishes one-sided count bounds and rejects empty or inverted ranges before item publication", async () => {
	const { client, schema, ownership, repository } = await openSchemaFn("when.RangeSchema");
	const validate = new Ajv2020({
		strict: false,
	})
		.addSchema(z.toJSONSchema(IdSchema), "IdSchema")
		.compile(schema);
	const query = {
		selector: {
			type: "item",
			itemUid: "water",
		},
		distance: "far",
	};
	for (const bounds of [
		{
			min: 2,
		},
		{
			max: 10,
		},
		{
			max: 0,
		},
		{
			min: 0,
			max: 0,
		},
		{},
		{
			min: -1,
		},
		{
			max: 0.5,
		},
	]) {
		const condition = {
			type: "range",
			query,
			...bounds,
		};
		expect(validate(condition), JSON.stringify(validate.errors)).toBe(
			RangeSchema.safeParse(condition).success,
		);
	}
	const project = await Effect.runPromise(
		repository.createProjectFx({
			...editorTestPayload,
			version: {
				major: 1,
				minor: 0,
			},
		}),
	);
	ownership.setProjectContextFn(project.projectId);
	const before = await Effect.runPromise(repository.readProjectFx(project.projectId));
	const editBoundsFn = (bounds: ReadonlyArray<Pick<RangeSchema.Type, "min" | "max">>) =>
		client.callTool({
			name: "edit_item",
			arguments: jsonToolInputFn({
				itemUid: "water",
				revision: project.revision,
				patch: {
					lines: [
						{
							uid: "water-line",
							title: "Produce",
							runtimeMs: 0,
							input: [],
							rules: [
								{
									type: "disable",
									when: bounds.map((bound) => ({
										type: "range",
										query,
										...bound,
									})),
								},
							],
						},
					],
				},
			}),
		});
	for (const bounds of [
		{},
		{
			min: 2,
			max: 1,
		},
	]) {
		const rejected = await editBoundsFn([
			bounds,
		]);
		expect(rejected.isError).toBe(true);
		expect(await Effect.runPromise(repository.readProjectFx(project.projectId))).toEqual(
			before,
		);
	}
	const saved = await editBoundsFn([
		{
			min: 2,
		},
		{
			max: 10,
		},
	]);
	expect(saved.isError).not.toBe(true);
	const after = await Effect.runPromise(repository.readProjectFx(project.projectId));
	const conditions = after?.config.itemById.get("water")?.lines[0]?.rules[0]?.when;
	expect(conditions).toEqual([
		{
			type: "range",
			query,
			min: 2,
		},
		{
			type: "range",
			query,
			max: 10,
		},
	]);
});
