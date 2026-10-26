import type { CallToolResult, McpServer } from "@modelcontextprotocol/server";
import { Effect } from "effect";
import { z } from "zod";
import { StudioToolAnnotations } from "~/authoring-mcp/constant/StudioToolAnnotations";
import { createCatalogInputSchemaFx } from "~/authoring-mcp/fx/createCatalogInputSchemaFx";
import { commitProjectConfigFx } from "~/authoring-mcp/fx/commitProjectConfigFx";
import { importTranslationsFx } from "~/authoring-mcp/fx/importTranslationsFx";
import { parseToolInputJsonFx } from "~/authoring-mcp/fx/parseToolInputJsonFx";
import { resolveSchemaIdFx } from "~/authoring-mcp/fx/resolveSchemaIdFx";
import { ImportTranslationsInputSchema } from "~/authoring-mcp/schema/ImportTranslationsInputSchema";
import { PatchTranslationsInputSchema } from "~/authoring-mcp/schema/PatchTranslationsInputSchema";
import { JsonToolInputSchema } from "~/authoring-mcp/schema/JsonToolInputSchema";
import { exportPackTranslationsFn } from "~/pack-translation/fn/exportPackTranslationsFn";
import { PackTranslationLanguageSchema } from "~/pack-translation/schema/PackTranslationLanguageSchema";
import { serializeGameConfigFn } from "~/game-config/fn/serializeGameConfigFn";
import { NonNegativeIntegerSchema } from "~/game-value/schema/NonNegativeIntegerSchema";
import { ProjectOperationError } from "~/project-authoring/error/ProjectOperationError";
import type { ProjectPayloadSchema } from "~/project-authoring/schema/ProjectPayloadSchema";
import type { ProjectRepository } from "~/project-authoring/service/ProjectRepository";

const ExportTranslationsInputSchema = z
	.strictObject({
		language: PackTranslationLanguageSchema,
		missing: z
			.boolean()
			.default(false)
			.describe("Return only untranslated or stale-source slots."),
		limit: z
			.number()
			.int()
			.min(1)
			.max(20)
			.optional()
			.describe("Missing-mode batch size; defaults to 20. Only valid with missing: true."),
		format: z
			.enum([
				"json",
				"text",
			])
			.default("json"),
	})
	.refine((input) => input.missing || input.limit === undefined, {
		message:
			"limit requires missing: true; ordinary exports always contain the complete language.",
		path: [
			"limit",
		],
	})
	.meta({
		id: "urn:serakki:schema:mcp:export-translations-input",
		$id: "urn:serakki:schema:mcp:export-translations-input",
		title: "Export translations tool input",
		description:
			"Export a complete language or a bounded batch of missing translations from current English source.",
		"x-serakki-canonical-validation": [
			"limit requires missing: true",
		],
	});

const DeleteTranslationsInputSchema = z
	.strictObject({
		language: PackTranslationLanguageSchema,
		revision: NonNegativeIntegerSchema,
	})
	.meta({
		$id: "urn:serakki:schema:mcp:delete-translations-input",
		title: "Delete translations input",
		description:
			"One translated language and the current project revision for guarded deletion.",
	});

/** Full files replace a language; missing batches have an explicit revision-guarded patch path. */
export const registerTranslationToolsFx = Effect.fn("registerTranslationToolsFx")(function* ({
	server,
	readProjectFx,
	repository,
	runToolFn,
	notifyProjectChangedFn,
}: {
	readonly server: McpServer;
	readonly readProjectFx: () => Effect.Effect<
		ProjectPayloadSchema.Type,
		unknown,
		ProjectRepository
	>;
	readonly repository: ProjectRepository.Service;
	readonly runToolFn: (
		effect: Effect.Effect<string | CallToolResult, unknown, ProjectRepository>,
	) => Promise<CallToolResult>;
	readonly notifyProjectChangedFn: (projectId: string) => void;
}) {
	const importSchemaId = yield* resolveSchemaIdFx(ImportTranslationsInputSchema);
	const patchSchemaId = yield* resolveSchemaIdFx(PatchTranslationsInputSchema);
	server.registerTool(
		"export_translations",
		{
			annotations: StudioToolAnnotations.readOnly,
			description:
				"Export current English sources with valid translations. Default JSON is the complete Studio file format. With missing: true, JSON returns {revision,total,missing,returned,document} containing the first missing/stale slots (limit defaults to 20, max 20). Translate that batch and use patch_translations, then export missing again until missing is zero. Never send a missing batch to import_translations. Full Markdown is preserved.",
			inputSchema: yield* createCatalogInputSchemaFx(ExportTranslationsInputSchema),
		},
		async ({ language, format, missing, limit }) =>
			runToolFn(
				readProjectFx().pipe(
					Effect.map((project) => {
						const exported = exportPackTranslationsFn(project.config, language);
						const untranslated = exported.entries.filter(
							(entry) => entry.translation.trim().length === 0,
						);
						const document = missing
							? {
									...exported,
									entries: untranslated.slice(0, limit ?? 20),
								}
							: exported;
						if (format === "json")
							return JSON.stringify(
								missing
									? {
											revision: project.revision,
											total: exported.entries.length,
											missing: untranslated.length,
											returned: document.entries.length,
											document,
										}
									: document,
								undefined,
								"\t",
							);
						return [
							`Project ID: ${document.projectId}`,
							`Revision: ${project.revision}`,
							`Language: ${document.language}`,
							`Fields: ${document.entries.length}`,
							`Total: ${exported.entries.length}; missing: ${untranslated.length}`,
							...(missing
								? [
										"Partial batch: use patch_translations, never import_translations.",
									]
								: []),
							...document.entries.map((entry) =>
								[
									entry.ref,
									`Target: ${JSON.stringify(entry.target)}`,
									`English:\n${entry.value}`,
									`Translation:\n${entry.translation}`,
								].join("\n"),
							),
						].join("\n\n");
					}),
				),
			),
	);
	server.registerTool(
		"import_translations",
		{
			annotations: StudioToolAnnotations.guardedReplace,
			description: `Import a complete exported translation JSON document at the current project revision. Replaces the entire document language; omitted entries remove that translation, blank translations use English, and other languages stay unchanged. Export/import removes dead source references. Do not import chunks as full documents. Input schema: ${JSON.stringify(importSchemaId)}.`,
			inputSchema: yield* createCatalogInputSchemaFx(JsonToolInputSchema),
		},
		async ({ input }) =>
			runToolFn(
				parseToolInputJsonFx(input, ImportTranslationsInputSchema).pipe(
					Effect.flatMap((decodedInput) =>
						readProjectFx().pipe(
							Effect.flatMap((project) =>
								importTranslationsFx({
									input: decodedInput,
									project,
									repository,
									notifyProjectChangedFn,
								}),
							),
						),
					),
				),
			),
	);
	server.registerTool(
		"patch_translations",
		{
			annotations: StudioToolAnnotations.guardedReplace,
			description: `Merge 1–20 translated entries at the exact revision returned by export_translations (missing: true). Input is {revision,document}, retaining the batch projectId, language, targets, refs and exact English values. Only supplied slots are replaced; omitted translations and other languages stay unchanged. Blank, duplicate, removed or stale-source entries reject the entire batch. Repeat missing export after each successful patch. Input schema: ${JSON.stringify(patchSchemaId)}.`,
			inputSchema: yield* createCatalogInputSchemaFx(JsonToolInputSchema),
		},
		async ({ input }) =>
			runToolFn(
				parseToolInputJsonFx(input, PatchTranslationsInputSchema).pipe(
					Effect.flatMap((decodedInput) =>
						readProjectFx().pipe(
							Effect.flatMap((project) =>
								importTranslationsFx({
									input: decodedInput,
									project,
									repository,
									notifyProjectChangedFn,
									mode: "patch",
								}),
							),
						),
					),
				),
			),
	);
	server.registerTool(
		"delete_translations",
		{
			annotations: StudioToolAnnotations.guardedReplace,
			description:
				"Delete one complete translated language from the open project at the current revision from project_json. Other languages and the canonical English source remain unchanged. Only cs and zh-Hans can be removed; a missing language rejects without a write.",
			inputSchema: yield* createCatalogInputSchemaFx(DeleteTranslationsInputSchema),
		},
		async ({ language, revision }) =>
			runToolFn(
				Effect.gen(function* () {
					const project = yield* readProjectFx();
					const config = serializeGameConfigFn(project.config);
					const translations = config.translations;
					if (translations?.[language] === undefined)
						return yield* Effect.fail(
							new ProjectOperationError({
								reason: "invalid-config",
								message: `Translation language ${language} does not exist in this project.`,
							}),
						);
					delete translations[language];
					if (Object.keys(translations).length === 0) delete config.translations;
					const commit = yield* commitProjectConfigFx({
						config,
						notifyProjectChangedFn,
						project,
						repository,
						revision,
					});
					return [
						"Deleted translations.",
						`Project ID: ${project.projectId}`,
						`Revision: ${commit.revision}`,
						`Language: ${language}`,
						"Other languages and the English source were preserved.",
					].join("\n");
				}),
			),
	);
});
