import Ajv2020 from "ajv/dist/2020";
import { Effect } from "effect";
import { afterEach, expect, it } from "vitest";
import { z } from "zod";
import { GameProjectJsonSchema } from "~/game-config-source/schema/GameProjectJsonSchema";
import { IdSchema } from "~/game-value/schema/IdSchema";
import { ItemSchema } from "~/item-definition/schema/ItemSchema";
import { LineSchema } from "~/production-line/schema/LineSchema";
import { editorTestPayload } from "~test/project-authoring/support/editorTestPayload";
import {
	cleanupMcpHarnesses,
	connectMcpClient,
	createMcpHarness,
	jsonToolInputFn,
} from "./support/createMcpHarness";

afterEach(cleanupMcpHarnesses);

it("admits Spaces only in rules through portable schema and MCP writes, rejecting remote input and Move reaches before publication", async () => {
	const { ownership, port, repository } = await createMcpHarness();
	await Effect.runPromise(ownership.startLocalFx);
	const client = await connectMcpClient(port);
	const response = await client.callTool({
		name: "schema",
		arguments: {
			format: "json",
			id: "ConditionQuerySchema",
			resolveDepth: 2,
		},
	});
	expect(response.isError).not.toBe(true);
	const content = response.content[0];
	if (content?.type !== "text") throw new Error("Missing condition query schema.");
	const validateQuery = new Ajv2020({
		strict: false,
	})
		.addSchema(z.toJSONSchema(IdSchema), "IdSchema")
		.compile(JSON.parse(content.text));
	const query = {
		selector: {
			type: "item",
			itemUid: "water",
		},
		distance: "spaces",
	};
	expect(validateQuery(query), JSON.stringify(validateQuery.errors)).toBe(true);
	const validateItem = new Ajv2020({
		strict: false,
	})
		.addSchema(GameProjectJsonSchema)
		.compile({
			$ref: `${GameProjectJsonSchema.$id}#/$defs/ItemSchema`,
		});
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
	const line = LineSchema.parse({
		uid: "check-possession",
		title: "Check possession",
		runtimeMs: 0,
		input: [],
		rules: [
			{
				type: "enable",
				when: [
					{
						type: "exists",
						query,
					},
				],
			},
		],
	});
	const candidates = [
		{
			...line,
			input: [
				{
					type: "materials",
					mode: "consume",
					quantity: {
						min: 1,
					},
					query,
				},
			],
		},
		{
			...line,
			input: [
				{
					type: "units",
					units: {
						cost: 1,
						from: "target",
					},
					query,
				},
			],
		},
		{
			...line,
			outcome: [
				{
					roll: [
						{
							type: "guaranteed",
							outcome: [
								{
									type: "move",
									distance: "spaces",
									rules: [],
								},
							],
						},
					],
				},
			],
		},
		line,
	];
	for (const [index, candidate] of candidates.entries()) {
		const accepted = index === candidates.length - 1;
		const item = {
			...editorTestPayload.config.items.water,
			lines: [
				candidate,
			],
		};
		expect(ItemSchema.safeParse(item).success).toBe(accepted);
		expect(validateItem(item), JSON.stringify(validateItem.errors)).toBe(accepted);
		const result = await client.callTool({
			name: "edit_item",
			arguments: jsonToolInputFn({
				itemUid: "water",
				revision: project.revision,
				patch: {
					lines: [
						candidate,
					],
				},
			}),
		});
		expect(result.isError === true).toBe(!accepted);
		if (!accepted)
			expect(await Effect.runPromise(repository.readProjectFx(project.projectId))).toEqual(
				before,
			);
	}
	const saved = await Effect.runPromise(repository.readProjectFx(project.projectId));
	expect(saved?.config.itemById.get("water")?.lines[0]?.rules[0]?.when[0]?.query).toEqual(query);
});
