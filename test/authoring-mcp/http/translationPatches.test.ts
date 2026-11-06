import { Effect } from "effect";
import { afterEach, expect, it, vi } from "vitest";
import { z } from "zod";
import { PackTranslationExchangeSchema } from "~/pack-translation/schema/PackTranslationExchangeSchema";
import { serializeGameConfigFn } from "~/game-config/fn/serializeGameConfigFn";
import { studioTestPayload } from "~test/project-authoring/support/studioTestPayload";
import {
	cleanupMcpHarnesses,
	connectMcpClient,
	createMcpHarness,
	jsonToolInputFn,
} from "./support/createMcpHarness";

afterEach(cleanupMcpHarnesses);

const BatchSchema = z.object({
	token: z.string().min(1),
	total: z.number(),
	missing: z.number(),
	returned: z.number(),
	document: PackTranslationExchangeSchema,
});

it("drains missing translations through guarded MCP batches while preserving completed work", async () => {
	const notifyProjectChangedFn = vi.fn();
	const { ownership, port, repository } = await createMcpHarness(
		Effect.runPromise,
		notifyProjectChangedFn,
	);
	const created = await Effect.runPromise(
		repository.createProjectFx({
			version: {
				major: 1,
				minor: 0,
			},
			resources: studioTestPayload.resources,
			config: {
				...studioTestPayload.config,
				translations: {
					cs: [
						{
							target: {
								type: "game",
								field: "title",
							},
							value: "Studio test",
							translation: "Studio test",
						},
						{
							target: {
								type: "item",
								itemUid: "water",
								field: "title",
							},
							value: "Old water",
							translation: "Stará voda",
						},
						{
							target: {
								type: "item",
								itemUid: "water",
								field: "description",
							},
							value: "Water",
							translation: " \n",
						},
						{
							target: {
								type: "item",
								itemUid: "deleted",
								field: "title",
							},
							value: "Gone",
							translation: "Pryč",
						},
					],
					"zh-Hans": [
						{
							target: {
								type: "item",
								itemUid: "water",
								field: "title",
							},
							value: "Water",
							translation: "水",
						},
					],
				},
			},
		}),
	);
	ownership.setProjectContextFn(created.projectId);
	await Effect.runPromise(ownership.startLocalFx);
	const client = await connectMcpClient(port);
	const before = await Effect.runPromise(repository.readProjectFx(created.projectId));
	if (!before) throw new Error("Missing source project.");
	const schema = await client.callTool({
		name: "schema",
		arguments: {
			format: "json",
			id: "urn:serakki:schema:mcp:patch-translations-input",
		},
	});
	expect(schema.isError).not.toBe(true);
	const readBatchFn = async () => {
		const result = await client.callTool({
			name: "export_translations",
			arguments: {
				language: "cs",
				missing: true,
				limit: 1,
				format: "json",
			},
		});
		expect(result.isError).not.toBe(true);
		const content = result.content[0];
		if (content?.type !== "text") throw new Error("Missing translation batch.");
		return BatchSchema.parse(JSON.parse(content.text));
	};
	const first = await readBatchFn();
	expect(first).toMatchObject({
		total: 3,
		missing: 2,
		returned: 1,
	});
	expect(first.document.entries[0]?.target).toEqual({
		type: "item",
		itemUid: "water",
		field: "title",
	});
	const firstPatch = {
		token: first.token,
		document: {
			...first.document,
			entries: first.document.entries.map((entry) => ({
				...entry,
				translation: "Voda",
			})),
		},
	};
	const applied = await client.callTool({
		name: "patch_translations",
		arguments: jsonToolInputFn(firstPatch),
	});
	expect(applied.isError).not.toBe(true);
	const second = await readBatchFn();
	expect(second).toMatchObject({
		total: 3,
		missing: 1,
		returned: 1,
	});
	expect(second.token).not.toBe(first.token);
	expect(second.document.entries[0]?.target).toEqual({
		type: "item",
		itemUid: "water",
		field: "description",
	});
	const accepted = {
		token: second.token,
		document: {
			...second.document,
			entries: second.document.entries.map((entry) => ({
				...entry,
				translation: "Čirá voda.",
			})),
		},
	};
	const afterFirstPatch = await Effect.runPromise(repository.readProjectFx(created.projectId));
	const entry = accepted.document.entries[0];
	if (!entry) throw new Error("Missing description entry.");
	for (const invalid of [
		firstPatch,
		{
			...accepted,
			document: {
				...accepted.document,
				entries: [
					{
						...entry,
						translation: " ",
					},
				],
			},
		},
		{
			...accepted,
			document: {
				...accepted.document,
				entries: [
					entry,
					{
						...entry,
						target: {
							type: "game",
							field: "title",
						},
						value: "Changed source",
					},
				],
			},
		},
	]) {
		const rejected = await client.callTool({
			name: "patch_translations",
			arguments: jsonToolInputFn(invalid),
		});
		expect(rejected.isError).toBe(true);
		expect(
			(await Effect.runPromise(repository.readProjectFx(created.projectId)))?.revision,
		).toBe(afterFirstPatch?.revision);
	}
	expect(notifyProjectChangedFn).toHaveBeenCalledTimes(1);
	const last = await client.callTool({
		name: "patch_translations",
		arguments: jsonToolInputFn(accepted),
	});
	expect(last.isError).not.toBe(true);
	const complete = await readBatchFn();
	expect(complete).toMatchObject({
		total: 3,
		missing: 0,
		returned: 0,
		document: {
			entries: [],
		},
	});
	const result = await Effect.runPromise(repository.readProjectFx(created.projectId));
	if (!result) throw new Error("Missing patched project.");
	expect(result.config.translations?.cs).toEqual([
		before.config.translations?.cs?.[0],
		before.config.translations?.cs?.[3],
		{
			target: {
				type: "item",
				itemUid: "water",
				field: "title",
			},
			value: "Water",
			translation: "Voda",
		},
		{
			target: {
				type: "item",
				itemUid: "water",
				field: "description",
			},
			value: "Water",
			translation: "Čirá voda.",
		},
	]);
	expect(result.config.translations?.["zh-Hans"]).toEqual(
		before.config.translations?.["zh-Hans"],
	);
	const { translations: _beforeTranslations, ...beforeConfig } = serializeGameConfigFn(
		before.config,
	);
	const { translations: _afterTranslations, ...afterConfig } = serializeGameConfigFn(
		result.config,
	);
	expect(afterConfig).toEqual(beforeConfig);
	expect(notifyProjectChangedFn).toHaveBeenCalledTimes(2);
});
