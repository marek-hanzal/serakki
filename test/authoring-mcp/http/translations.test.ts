import { Effect } from "effect";
import { afterEach, expect, it, vi } from "vitest";
import { z } from "zod";
import { serializeGameConfigFn } from "~/game-config/fn/serializeGameConfigFn";
import { PackTranslationExchangeSchema } from "~/pack-translation/schema/PackTranslationExchangeSchema";
import { studioTestPayload } from "~test/project-authoring/support/studioTestPayload";
import {
	cleanupMcpHarnesses,
	connectMcpClient,
	createMcpHarness,
	jsonToolInputFn,
	readMcpProjectTokenFn,
	readMcpReceiptTokenFn,
} from "./support/createMcpHarness";

afterEach(cleanupMcpHarnesses);

it("exchanges and deletes one complete language through MCP without accepting stale source writes", async () => {
	const notifyProjectChangedFn = vi.fn();
	const { ownership, port, repository } = await createMcpHarness(
		Effect.runPromise,
		notifyProjectChangedFn,
	);
	await Effect.runPromise(
		repository.createProjectFx({
			version: {
				major: 1,
				minor: 0,
			},
			resources: studioTestPayload.resources,
			config: {
				...studioTestPayload.config,
				meta: {
					...studioTestPayload.config.meta,
					id: "translation-io",
				},
				translations: {
					cs: [
						{
							target: {
								type: "item",
								itemUid: "deleted",
								field: "title",
							},
							value: "Deleted item",
							translation: "Smazaný předmět",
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
	ownership.setProjectContextFn("translation-io");
	await Effect.runPromise(ownership.startLocalFx);
	const client = await connectMcpClient(port);
	const exported = await client.callTool({
		name: "export_translations",
		arguments: {
			language: "cs",
			format: "json",
		},
	});
	expect(exported.isError).not.toBe(true);
	const content = exported.content[0];
	if (content?.type !== "text") throw new Error("Missing exported translation document.");
	const document = PackTranslationExchangeSchema.parse(JSON.parse(content.text));
	expect(
		document.entries.some(
			({ target }) => target.type === "item" && target.itemUid === "deleted",
		),
	).toBe(false);
	const translated = {
		...document,
		entries: document.entries.map((entry) => ({
			...entry,
			translation:
				entry.target.type === "item" &&
				entry.target.itemUid === "water" &&
				entry.target.field === "title"
					? "Voda"
					: "",
		})),
	};
	const imported = await client.callTool({
		name: "import_translations",
		arguments: jsonToolInputFn({
			token: readMcpReceiptTokenFn(exported),
			document: translated,
		}),
	});
	expect(imported.isError).not.toBe(true);
	expect(notifyProjectChangedFn).toHaveBeenCalledExactlyOnceWith("translation-io");
	const project = await Effect.runPromise(repository.readProjectFx("translation-io"));
	if (project === null) throw new Error("Expected imported project.");
	expect(project.config.itemById.get("water")?.title).toBe("Water");
	expect(project.config.translations?.cs).toEqual([
		{
			target: {
				type: "item",
				itemUid: "water",
				field: "title",
			},
			value: "Water",
			translation: "Voda",
		},
	]);
	expect(project.config.translations?.["zh-Hans"]).toEqual([
		{
			target: {
				type: "item",
				itemUid: "water",
				field: "title",
			},
			value: "Water",
			translation: "水",
		},
	]);
	const overview = await client.callTool({
		name: "project_json",
		arguments: {},
	});
	const overviewContent = overview.content[0];
	if (overviewContent?.type !== "text") throw new Error("Missing project configuration.");
	const overviewDocument = z
		.object({
			config: z.record(z.string(), z.unknown()),
		})
		.parse(JSON.parse(overviewContent.text));
	expect(Object.hasOwn(overviewDocument.config, "translations")).toBe(false);
	const stale = await client.callTool({
		name: "import_translations",
		arguments: jsonToolInputFn({
			token: readMcpReceiptTokenFn(exported),
			document: translated,
		}),
	});
	expect(stale.isError).toBe(true);
	expect(notifyProjectChangedFn).toHaveBeenCalledOnce();
	const sourceChange = await Effect.runPromise(
		repository.replaceConfigFx({
			projectId: project.projectId,
			expectedRevision: project.revision,
			config: {
				...serializeGameConfigFn(project.config),
				items: {
					...serializeGameConfigFn(project.config).items,
					water: {
						...studioTestPayload.config.items.water,
						title: "Fresh water",
					},
				},
			},
		}),
	);
	const sourceToken = await readMcpProjectTokenFn(client);
	const oldSource = await client.callTool({
		name: "import_translations",
		arguments: jsonToolInputFn({
			token: sourceToken,
			document: translated,
		}),
	});
	expect(oldSource.isError).toBe(true);
	expect((await Effect.runPromise(repository.readProjectFx(project.projectId)))?.revision).toBe(
		sourceChange.revision,
	);
	expect(notifyProjectChangedFn).toHaveBeenCalledOnce();
	for (const input of [
		{
			language: "cs",
			token: readMcpReceiptTokenFn(exported),
		},
		{
			language: "en",
			token: sourceToken,
		},
	]) {
		const rejected = await client.callTool({
			name: "delete_translations",
			arguments: input,
		});
		expect(rejected.isError).toBe(true);
	}
	expect((await Effect.runPromise(repository.readProjectFx(project.projectId)))?.revision).toBe(
		sourceChange.revision,
	);
	expect(notifyProjectChangedFn).toHaveBeenCalledOnce();
	const deleted = await client.callTool({
		name: "delete_translations",
		arguments: {
			language: "cs",
			token: sourceToken,
		},
	});
	expect(deleted.isError).not.toBe(true);
	const remaining = await Effect.runPromise(repository.readProjectFx(project.projectId));
	if (remaining === null) throw new Error("Expected project after language deletion.");
	expect(remaining.config.translations).toEqual({
		"zh-Hans": project.config.translations?.["zh-Hans"],
	});
	expect(project.config.translations?.cs).toHaveLength(1);
	expect(remaining.config.itemById.get("water")?.title).toBe("Fresh water");
	expect(notifyProjectChangedFn).toHaveBeenCalledTimes(2);
	const missing = await client.callTool({
		name: "delete_translations",
		arguments: {
			language: "cs",
			token: readMcpReceiptTokenFn(deleted),
		},
	});
	expect(missing.isError).toBe(true);
	expect(notifyProjectChangedFn).toHaveBeenCalledTimes(2);
	const lastLanguage = await client.callTool({
		name: "delete_translations",
		arguments: {
			language: "zh-Hans",
			token: readMcpReceiptTokenFn(deleted),
		},
	});
	expect(lastLanguage.isError).not.toBe(true);
	const cleared = await Effect.runPromise(repository.readProjectFx(project.projectId));
	if (cleared === null) throw new Error("Expected project after last language deletion.");
	expect(Object.hasOwn(cleared.config, "translations")).toBe(false);
	expect(cleared.config.itemById.get("water")?.title).toBe("Fresh water");
	expect(notifyProjectChangedFn).toHaveBeenCalledTimes(3);
});
