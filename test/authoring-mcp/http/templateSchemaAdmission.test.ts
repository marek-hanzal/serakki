import Ajv2020 from "ajv/dist/2020";
import { Effect } from "effect";
import { afterEach, expect, it, vi } from "vitest";
import { z } from "zod";

import { CreateTemplateInputSchema } from "~/authoring-mcp/schema/CreateTemplateInputSchema";
import { EditTemplateInputSchema } from "~/authoring-mcp/schema/EditTemplateInputSchema";
import { editorTestPayload } from "~test/project-authoring/support/editorTestPayload";
import {
	cleanupMcpHarnesses,
	connectMcpClient,
	createMcpHarness,
	jsonToolInputFn,
} from "./support/createMcpHarness";

afterEach(cleanupMcpHarnesses);

const textFn = (result: { content: unknown }) => {
	const blocks = z
		.array(
			z.object({
				type: z.literal("text"),
				text: z.string(),
			}),
		)
		.parse(result.content);
	return blocks.map((block) => block.text).join("\n");
};

const openProjectFn = async () => {
	const notifyFn = vi.fn();
	const { ownership, port, repository } = await createMcpHarness(Effect.runPromise, notifyFn);
	const config = structuredClone(editorTestPayload.config);
	config.items.stone = {
		...config.items.water!,
		uid: "stone",
		title: "Stone",
	};
	config.templates = [
		{
			uid: "initial",
			title: "Initial",
			width: 2,
			height: 2,
			board: [
				{
					x: 1,
					y: 1,
					itemUid: "water",
				},
			],
		},
	];
	const project = await Effect.runPromise(
		repository.createProjectFx({
			version: {
				major: 1,
				minor: 0,
			},
			config,
			resources: editorTestPayload.resources,
		}),
	);
	ownership.setProjectContextFn(project.projectId);
	await Effect.runPromise(ownership.startLocalFx);
	const client = await connectMcpClient(port);
	const readFn = async () => {
		const saved = await Effect.runPromise(repository.readProjectFx(project.projectId));
		if (saved === null) throw new Error("Missing test project.");
		return saved;
	};
	const schemaFn = async (id: string) => {
		const result = await client.callTool({
			name: "schema",
			arguments: {
				format: "json",
				id,
				resolveDepth: 2,
			},
		});
		expect(result.isError, textFn(result)).not.toBe(true);
		return z.record(z.string(), z.unknown()).parse(JSON.parse(textFn(result)));
	};
	return {
		client,
		readFn,
		schemaFn,
		notifyFn,
	};
};

const canonicalChecks = [
	"template-board-bounds",
	"distinct-template-cells",
];

it("marks create geometry admission in real schema and rejects invalid inputs before publication", async () => {
	const { client, readFn, schemaFn, notifyFn } = await openProjectFn();
	const schema = await schemaFn("urn:serakki:schema:mcp:create-template-input");
	expect(schema["x-serakki-canonical-validation"]).toEqual(canonicalChecks);
	const validate = new Ajv2020({
		strict: false,
	}).compile(schema);
	const water = {
		x: 0,
		y: 0,
		itemUid: "water",
	};
	const cases = [
		{
			fields: {
				width: 2,
				height: 2,
				board: [
					water,
				],
			},
			inputValid: true,
			saved: true,
		},
		{
			fields: {
				board: [
					water,
					{
						...water,
						itemUid: "stone",
					},
				],
			},
			inputValid: false,
			error: "Template items must occupy distinct cells.",
		},
		{
			fields: {
				width: 2,
				board: [
					{
						...water,
						x: 2,
					},
				],
			},
			inputValid: false,
			error: "Template item is outside its board dimensions.",
		},
		{
			fields: {
				height: 2,
				board: [
					{
						...water,
						y: 2,
					},
				],
			},
			inputValid: false,
			error: "Template item is outside its board dimensions.",
		},
		{
			fields: {
				board: [
					{
						...water,
						x: (await readFn()).config.meta.board.width,
					},
				],
			},
			inputValid: true,
			error: "Template item is outside its board dimensions.",
		},
		{
			fields: {
				board: [
					{
						...water,
						itemUid: "missing",
					},
				],
			},
			inputValid: true,
			error: "item missing does not exist",
		},
		{
			fields: {},
			inputValid: true,
			saved: true,
		},
	];
	let writes = 0;
	for (const [index, scenario] of cases.entries()) {
		const before = await readFn();
		const input = {
			revision: before.revision,
			title: `Created ${index}`,
			...scenario.fields,
		};
		// Standard JSON Schema cannot compare coordinates with dimensions or enforce coordinate uniqueness.
		expect(validate(input), JSON.stringify(validate.errors)).toBe(true);
		expect(CreateTemplateInputSchema.safeParse(input).success).toBe(scenario.inputValid);
		const result = await client.callTool({
			name: "create_template",
			arguments: jsonToolInputFn(input),
		});
		const after = await readFn();
		if (scenario.saved) {
			writes += 1;
			expect(result.isError, textFn(result)).not.toBe(true);
			expect(after.revision).toBeGreaterThan(before.revision);
			expect(
				after.config.templates!.find((template) => template.title === input.title),
			).toMatchObject({
				width: scenario.fields.width ?? before.config.meta.board.width,
				height: scenario.fields.height ?? before.config.meta.board.height,
				board: scenario.fields.board ?? [],
			});
		} else {
			expect(result.isError).toBe(true);
			expect(textFn(result)).toContain(scenario.error);
			expect(after).toEqual(before);
		}
		expect(notifyFn).toHaveBeenCalledTimes(writes);
	}
});

it("marks edit patch geometry while validating omitted dimensions and retained cells in the complete candidate", async () => {
	const { client, readFn, schemaFn, notifyFn } = await openProjectFn();
	const schema = await schemaFn("urn:serakki:schema:mcp:edit-template-input");
	expect(schema).toMatchObject({
		properties: {
			patch: {
				"x-serakki-canonical-validation": canonicalChecks,
			},
		},
	});
	const validate = new Ajv2020({
		strict: false,
	}).compile(schema);
	const water = {
		x: 0,
		y: 0,
		itemUid: "water",
	};
	const cases = [
		{
			patch: {
				board: [
					water,
					{
						...water,
						itemUid: "stone",
					},
				],
			},
			inputValid: false,
			error: "Template items must occupy distinct cells.",
		},
		{
			patch: {
				width: 2,
				board: [
					{
						...water,
						x: 2,
					},
				],
			},
			inputValid: false,
			error: "Template item is outside its board dimensions.",
		},
		{
			patch: {
				board: [
					{
						...water,
						x: 2,
					},
				],
			},
			inputValid: true,
			error: "Template item is outside its board dimensions.",
		},
		{
			patch: {
				width: 1,
			},
			inputValid: true,
			error: "Template item is outside its board dimensions.",
		},
		{
			patch: {
				title: "Renamed",
			},
			inputValid: true,
			saved: true,
		},
		{
			patch: {
				width: 1,
				height: 1,
				board: [
					water,
				],
			},
			inputValid: true,
			saved: true,
		},
	];
	let writes = 0;
	for (const scenario of cases) {
		const before = await readFn();
		const input = {
			revision: before.revision,
			templateUid: "initial",
			patch: scenario.patch,
		};
		expect(validate(input), JSON.stringify(validate.errors)).toBe(true);
		expect(EditTemplateInputSchema.safeParse(input).success).toBe(scenario.inputValid);
		const result = await client.callTool({
			name: "edit_template",
			arguments: jsonToolInputFn(input),
		});
		const after = await readFn();
		if (scenario.saved) {
			writes += 1;
			expect(result.isError, textFn(result)).not.toBe(true);
			expect(after.revision).toBeGreaterThan(before.revision);
			expect(after.config.templates![0]).toEqual({
				...before.config.templates![0],
				...scenario.patch,
			});
		} else {
			expect(result.isError).toBe(true);
			expect(textFn(result)).toContain(scenario.error);
			expect(after).toEqual(before);
		}
		expect(notifyFn).toHaveBeenCalledTimes(writes);
	}
});
