import { Effect } from "effect";
import { afterEach, expect, it, vi } from "vitest";
import { z } from "zod";
import { PackTranslationExchangeSchema } from "~studio/pack-translation/schema/PackTranslationExchangeSchema";
import {
	StudioTestUids as U,
	studioTestPayload,
} from "~test/project-authoring/support/studioTestPayload";
import {
	cleanupMcpHarnesses,
	createMcpHarness,
	jsonToolInputFn,
	readMcpReceiptTokenFn,
} from "./support/createMcpHarness";
import { toolJsonFn } from "./support/toolText";

afterEach(cleanupMcpHarnesses);

const BatchSchema = z.object({
	token: z.string().min(1),
	total: z.number(),
	missing: z.number(),
	returned: z.number(),
	document: PackTranslationExchangeSchema,
});

it("drains missing translations in counted batches and drops the map with its last language", async () => {
	const notifyFn = vi.fn();
	const { client, project, repository } = await createMcpHarness({
		notifyProjectChangedFn: notifyFn,
		project: {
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
								itemUid: U.water,
								field: "title",
							},
							value: "Old water",
							translation: "Stará voda",
						},
					],
					"zh-Hans": [
						{
							target: {
								type: "item",
								itemUid: U.water,
								field: "title",
							},
							value: "Water",
							translation: "水",
						},
					],
				},
			},
		},
	});
	const readBatchFn = async () => {
		const result = await client.callTool({
			name: "export_translations",
			arguments: {
				language: "cs",
				missing: true,
				limit: 1,
			},
		});
		return BatchSchema.parse(toolJsonFn(result));
	};
	const first = await readBatchFn();
	expect(first).toMatchObject({
		total: 9,
		missing: 8,
		returned: 1,
	});
	expect(first.document.entries[0]?.target).toEqual({
		type: "item",
		itemUid: U.water,
		field: "title",
	});
	const patched = await client.callTool({
		name: "patch_translations",
		arguments: jsonToolInputFn({
			token: first.token,
			document: {
				...first.document,
				entries: first.document.entries.map((entry) => ({
					...entry,
					translation: "Voda",
				})),
			},
		}),
	});
	expect(toolJsonFn(patched)).toEqual({
		language: "cs",
		patched: 1,
		translations: 2,
		token: readMcpReceiptTokenFn(patched),
	});
	const overview = await client.callTool({
		name: "project_json",
		arguments: {},
	});
	const overviewDocument = z
		.object({
			config: z.record(z.string(), z.unknown()),
		})
		.parse(toolJsonFn(overview));
	expect(Object.hasOwn(overviewDocument.config, "translations")).toBe(false);
	const second = await readBatchFn();
	expect(second).toMatchObject({
		total: 9,
		missing: 7,
		returned: 1,
	});
	expect(second.document.entries[0]?.target).toEqual({
		type: "item",
		itemUid: U.water,
		field: "description",
	});
	const readFn = async () => {
		const saved = await Effect.runPromise(repository.readProjectFx(project.projectId));
		if (saved === null) throw new Error("Missing translated project.");
		return saved.config;
	};
	expect((await readFn()).translations?.cs).toContainEqual({
		target: {
			type: "item",
			itemUid: U.water,
			field: "title",
		},
		value: "Water",
		translation: "Voda",
	});

	const deleted = await client.callTool({
		name: "delete_translations",
		arguments: {
			language: "cs",
			token: second.token,
		},
	});
	expect(deleted.isError).not.toBe(true);
	expect((await readFn()).translations).toEqual({
		"zh-Hans": project.config.translations?.["zh-Hans"],
	});
	const lastLanguage = await client.callTool({
		name: "delete_translations",
		arguments: {
			language: "zh-Hans",
			token: readMcpReceiptTokenFn(deleted),
		},
	});
	expect(lastLanguage.isError).not.toBe(true);
	expect(Object.hasOwn(await readFn(), "translations")).toBe(false);
	expect(notifyFn).toHaveBeenCalledTimes(3);
});
