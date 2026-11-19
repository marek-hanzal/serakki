import { OpaqueIdSchema } from "~/game-value/schema/OpaqueIdSchema";
import { readAuthoringTextResultFn } from "~studio/authoring-mcp/fn/readAuthoringTextResultFn";
import { readSingleLineValueFn } from "~/game-config-diagnostic/fn/readSingleLineValueFn";
import { escapeJsonLineSeparatorsFn } from "~/game-config-diagnostic/fn/escapeJsonLineSeparatorsFn";
import { Effect } from "effect";
import { z } from "zod";
import { StudioToolAnnotations } from "~studio/authoring-mcp/constant/StudioToolAnnotations";
import { createCatalogInputSchemaFx } from "~studio/authoring-mcp/fx/createCatalogInputSchemaFx";
import { commitProjectConfigFx } from "~studio/authoring-mcp/fx/commitProjectConfigFx";
import { importTranslationsFx } from "~studio/authoring-mcp/fx/importTranslationsFx";
import { parseToolInputJsonFx } from "~studio/authoring-mcp/fx/parseToolInputJsonFx";
import { resolveSchemaIdFx } from "~studio/authoring-mcp/fx/resolveSchemaIdFx";
import { ImportTranslationsInputSchema } from "~studio/authoring-mcp/schema/ImportTranslationsInputSchema";
import { PatchTranslationsInputSchema } from "~studio/authoring-mcp/schema/PatchTranslationsInputSchema";
import { JsonToolInputSchema } from "~studio/authoring-mcp/schema/JsonToolInputSchema";
import { exportPackTranslationsFn } from "~studio/pack-translation/fn/exportPackTranslationsFn";
import { PackTranslationLanguageSchema } from "~/pack-translation/schema/PackTranslationLanguageSchema";
import { serializeGameConfigFn } from "~/game-config/fn/serializeGameConfigFn";
import { ProjectOperationError } from "~studio/project-authoring/error/ProjectOperationError";
import type { StudioMcpConfigTools } from "~studio/authoring-mcp/type/StudioMcpConfigTools";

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
		// An explicit $id here would rebase refs inside the definition emitted by tools/list.
		id: "urn:serakki:schema:mcp:export-translations-input",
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
		token: OpaqueIdSchema,
	})
	.meta({
		$id: "urn:serakki:schema:mcp:delete-translations-input",
		title: "Delete translations input",
		description: "One translated language and the current project token for guarded deletion.",
	});

/** Full files replace a language; missing batches have an explicit token-guarded patch path. */
export const registerTranslationToolsFx = Effect.fn("registerTranslationToolsFx")(function* ({
	server,
	readProjectFx,
	writeProjectFx,
	runToolFn,
	notifyProjectChangedFn,
}: StudioMcpConfigTools) {
	const importSchemaId = yield* resolveSchemaIdFx(ImportTranslationsInputSchema);
	const patchSchemaId = yield* resolveSchemaIdFx(PatchTranslationsInputSchema);
	server.registerTool(
		"export_translations",
		{
			annotations: StudioToolAnnotations.readOnly,
			description:
				"Export current English sources with valid translations. Default JSON text is the complete Studio file format; copy structuredContent.token for import. With missing: true, JSON text returns {token,total,missing,returned,document} containing the first missing/stale slots (limit defaults to 20, max 20). Translate that batch and use patch_translations, then export missing again until missing is zero. Never send a missing batch to import_translations. Full Markdown is preserved.",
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
						if (format === "json") {
							const text = JSON.stringify(
								missing
									? {
											token: project.token,
											total: exported.entries.length,
											missing: untranslated.length,
											returned: document.entries.length,
											document,
										}
									: document,
							);
							return readAuthoringTextResultFn(text, project.token);
						}
						const text = [
							`Project ID: ${readSingleLineValueFn(document.projectId)}`,
							`Token: ${project.token}`,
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
									readSingleLineValueFn(entry.ref),
									`Target: ${escapeJsonLineSeparatorsFn(JSON.stringify(entry.target))}`,
									entry.target.field === "title"
										? `English: ${readSingleLineValueFn(entry.value)}`
										: `English:\n${entry.value}`,
									entry.target.field === "title"
										? `Translation: ${readSingleLineValueFn(entry.translation)}`
										: `Translation:\n${entry.translation}`,
								].join("\n"),
							),
						].join("\n\n");
						return readAuthoringTextResultFn(text, project.token);
					}),
				),
			),
	);
	server.registerTool(
		"import_translations",
		{
			annotations: StudioToolAnnotations.guardedReplace,
			description: `Import a complete exported translation JSON document using the token from export_translations. Replaces the entire document language; omitted entries remove that translation, blank translations use English, and other languages stay unchanged. Export/import removes dead source references. Do not import chunks as full documents. Input schema: ${JSON.stringify(importSchemaId)}.`,
			inputSchema: yield* createCatalogInputSchemaFx(JsonToolInputSchema),
		},
		async ({ input }) =>
			runToolFn(
				parseToolInputJsonFx(input, ImportTranslationsInputSchema).pipe(
					Effect.flatMap((decodedInput) =>
						writeProjectFx(decodedInput.token, (project, repository) =>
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
	);
	server.registerTool(
		"patch_translations",
		{
			annotations: StudioToolAnnotations.guardedReplace,
			description: `Merge 1–20 translated entries using the token returned by export_translations (missing: true). Input is {token,document}, retaining the batch projectId, language, targets, refs and exact English values. Only supplied slots are replaced; omitted translations and other languages stay unchanged. Blank, duplicate, removed or stale-source entries reject the entire batch. Repeat missing export after each successful patch. Input schema: ${JSON.stringify(patchSchemaId)}.`,
			inputSchema: yield* createCatalogInputSchemaFx(JsonToolInputSchema),
		},
		async ({ input }) =>
			runToolFn(
				parseToolInputJsonFx(input, PatchTranslationsInputSchema).pipe(
					Effect.flatMap((decodedInput) =>
						writeProjectFx(decodedInput.token, (project, repository) =>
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
	);
	server.registerTool(
		"delete_translations",
		{
			annotations: StudioToolAnnotations.guardedReplace,
			description:
				"Delete one complete translated language from the open project using the token from project_json. Other languages and the canonical English source remain unchanged. Only cs and zh-Hans can be removed; a missing language rejects without a write.",
			inputSchema: yield* createCatalogInputSchemaFx(DeleteTranslationsInputSchema),
		},
		async ({ language, token }) =>
			runToolFn(
				writeProjectFx(token, (project, repository) =>
					Effect.gen(function* () {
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
						yield* commitProjectConfigFx({
							config,
							notifyProjectChangedFn,
							project,
							repository,
						});
						return [
							"Deleted translations.",
							`Project ID: ${project.projectId}`,
							`Language: ${language}`,
							"Other languages and the English source were preserved.",
						].join("\n");
					}),
				),
			),
	);
});
