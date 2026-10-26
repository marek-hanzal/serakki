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
		format: z
			.enum([
				"json",
				"text",
			])
			.default("json"),
	})
	.meta({
		id: "urn:serakki:schema:mcp:export-translations-input",
		$id: "urn:serakki:schema:mcp:export-translations-input",
		title: "Export translations tool input",
		description:
			"Export every live English source field and its current translation for one language.",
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

/** Translation files are whole-language exchanges, never per-page or per-row replacement patches. */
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
	server.registerTool(
		"export_translations",
		{
			annotations: StudioToolAnnotations.readOnly,
			description:
				"Export one complete language from current English source fields, with existing valid translations. JSON is the exact Studio file format; text is a human-readable view. Read project_json for the current revision before import. This returns the complete document, including full Markdown; prefer Studio file export for large projects.",
			inputSchema: yield* createCatalogInputSchemaFx(ExportTranslationsInputSchema),
		},
		async ({ language, format }) =>
			runToolFn(
				readProjectFx().pipe(
					Effect.map((project) => {
						const document = exportPackTranslationsFn(project.config, language);
						if (format === "json") return JSON.stringify(document, undefined, "\t");
						return [
							`Project ID: ${document.projectId}`,
							`Revision: ${project.revision}`,
							`Language: ${document.language}`,
							`Fields: ${document.entries.length}`,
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
