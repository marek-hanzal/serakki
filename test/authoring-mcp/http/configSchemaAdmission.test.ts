import Ajv2020 from "ajv/dist/2020";
import { Effect } from "effect";
import { afterEach, expect, it } from "vitest";
import { z } from "zod";

import { MusicSchema } from "~/game-config/schema/MusicSchema";
import { StartSchema } from "~/game-start/schema/StartSchema";
import { QuantitySchema } from "~/item-definition/schema/QuantitySchema";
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
		name: "schema_json",
		arguments: {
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
		}).compile(schema);
		// Standard JSON Schema cannot compare siblings or project uniqueness by a field.
		expect(validate(valid), JSON.stringify(validate.errors)).toBe(true);
		expect(validate(invalid), JSON.stringify(validate.errors)).toBe(true);
		expect(canonical.safeParse(valid).success).toBe(true);
		expect(canonical.safeParse(invalid).success).toBe(false);
	},
);
