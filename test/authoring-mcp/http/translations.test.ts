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
} from "./support/createMcpHarness";

afterEach(cleanupMcpHarnesses);

it("exchanges a complete language through MCP without leaking dictionaries or accepting stale source writes", async () => {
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
			revision: created.revision,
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
			revision: created.revision,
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
	const oldSource = await client.callTool({
		name: "import_translations",
		arguments: jsonToolInputFn({
			revision: sourceChange.revision,
			document: translated,
		}),
	});
	expect(oldSource.isError).toBe(true);
	expect((await Effect.runPromise(repository.readProjectFx(project.projectId)))?.revision).toBe(
		sourceChange.revision,
	);
	expect(notifyProjectChangedFn).toHaveBeenCalledOnce();
});
