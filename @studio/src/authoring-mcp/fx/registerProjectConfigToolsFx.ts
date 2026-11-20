import { EngineImage } from "~/engine-worker/service/EngineImage";
import { readAuthoringTextResultFn } from "~studio/authoring-mcp/fn/readAuthoringTextResultFn";
import type { ProjectPayloadSchema } from "~studio/project-authoring/schema/ProjectPayloadSchema";
import { createCatalogInputSchemaFx } from "~studio/authoring-mcp/fx/createCatalogInputSchemaFx";
import { StudioToolAnnotations } from "~studio/authoring-mcp/constant/StudioToolAnnotations";
import { formatVersionFn } from "~studio/game-version/fn/formatVersionFn";
import type { StudioMcpConfigTools } from "~studio/authoring-mcp/type/StudioMcpConfigTools";
import { Effect } from "effect";
import { z } from "zod";

import { EditProjectInputSchema } from "~studio/authoring-mcp/schema/EditProjectInputSchema";
import { JsonToolInputSchema } from "~studio/authoring-mcp/schema/JsonToolInputSchema";
import { editProjectFx } from "~studio/authoring-mcp/fx/editProjectFx";
import { parseToolInputJsonFx } from "~studio/authoring-mcp/fx/parseToolInputJsonFx";
import { readProjectValidationFx } from "~studio/authoring-mcp/fx/readProjectValidationFx";
import type { createMcpEvidenceFx } from "~studio/authoring-mcp/fx/createMcpEvidenceFx";
import { resolveSchemaIdFx } from "~studio/authoring-mcp/fx/resolveSchemaIdFx";

const ProjectConfigInputSchema = z
	.object({
		section: EditProjectInputSchema.shape.patch
			.keyof()
			.optional()
			.describe(
				"Read one editable section. Omit to read the complete non-item configuration.",
			),
	})
	.strict()
	.meta({
		$id: "urn:serakki:schema:mcp:project-json-input",
		title: "Project configuration tool input",
		description: "Read all non-item configuration or one editable section.",
	});

const ValidateProjectInputSchema = z
	.object({
		format: z
			.enum([
				"text",
				"json",
			])
			.default("text")
			.describe(
				"Readable text or a JSON report with canonical diagnostics and exact path segments.",
			),
		includeWarnings: z
			.boolean()
			.default(false)
			.describe(
				"Include advisory warning details: unused resources and unreachable or dangling Items. Error details and both counts are always returned; true can produce a large response.",
			),
		publishReport: z
			.boolean()
			.default(false)
			.describe("Retain this result as a shareable MCP resource."),
	})
	.strict()
	.meta({
		$id: "urn:serakki:schema:mcp:validate-project-input",
		title: "Validate project tool input",
		description:
			"Defaults to error details and error/warning counts. Opt into advisory warning details only for a targeted review.",
	});

const readProjectConfigResultFn = (
	project: ProjectPayloadSchema.Type & {
		readonly token: string;
	},
	section: z.output<typeof ProjectConfigInputSchema>["section"],
) => {
	const {
		itemById: _items,
		$schema: _schema,
		translations: _translations,
		...config
	} = project.config;
	const text = JSON.stringify({
		projectId: project.projectId,
		token: project.token,
		version: formatVersionFn(project.version),
		config:
			section === undefined
				? config
				: {
						[section]: config[section],
					},
	});
	return readAuthoringTextResultFn(text, project.token);
};

/** Non-item project configuration: section reads, token-guarded section replacement and validation. */
// Schema preparation must not split the synchronous registration segment.
export const registerProjectConfigToolsFx = Effect.fn("registerProjectConfigToolsFx")(function* ({
	notifyProjectChangedFn,
	publishValidationReportFx,
	readValidationReportEpochFn,
	readProjectFx,
	writeProjectFx,
	runToolFn,
	server,
}: Pick<
	StudioMcpConfigTools,
	"server" | "readProjectFx" | "writeProjectFx" | "notifyProjectChangedFn" | "runToolFn"
> & {
	readonly publishValidationReportFx: createMcpEvidenceFx.Output["publishFx"];
	readonly readValidationReportEpochFn: () => number;
}) {
	const image = yield* EngineImage;
	const editProjectInputSchemaId = yield* resolveSchemaIdFx(EditProjectInputSchema);
	server.registerTool(
		"project_json",
		{
			annotations: StudioToolAnnotations.readOnly,
			description:
				"Read non-item project config and token as JSON, excluding translation dictionaries. Pass section to read one editable section under config. Omit section for the full non-item config. Use export_translations for translated content, material_read for one Material, or item_read and space_read (format json) for focused documents.",
			inputSchema: yield* createCatalogInputSchemaFx(ProjectConfigInputSchema),
		},
		async ({ section }) =>
			runToolFn(
				readProjectFx().pipe(
					Effect.map((project) => readProjectConfigResultFn(project, section)),
				),
			),
	);
	server.registerTool(
		"edit_project",
		{
			annotations: StudioToolAnnotations.replace,
			description: `Replace supplied non-item sections; omitted sections stay unchanged, null clears Music/SFX. Read the section with project_json and preserve unchanged values within it. Required token; immutable meta.id. Input schema: ${JSON.stringify(editProjectInputSchemaId)}.`,
			inputSchema: yield* createCatalogInputSchemaFx(JsonToolInputSchema),
		},
		async ({ input }) =>
			runToolFn(
				parseToolInputJsonFx(input, EditProjectInputSchema).pipe(
					Effect.flatMap((decodedInput) =>
						writeProjectFx(decodedInput.token, (project, repository) =>
							editProjectFx({
								input: decodedInput,
								notifyProjectChangedFn,
								project,
								repository,
							}),
						),
					),
				),
			),
	);
	server.registerTool(
		"validate_project",
		{
			annotations: StudioToolAnnotations.readOnly,
			description:
				"Validate accepted gameplay semantics and resource references. Returns project/revision, error and warning counts, and exact paths for all errors. format:json returns canonical diagnostics. Set includeWarnings:true for advisory details. Set publishReport:true for a shareable MCP resource pinned to this result.",
			inputSchema: yield* createCatalogInputSchemaFx(ValidateProjectInputSchema),
		},
		async (input) =>
			runToolFn(
				Effect.gen(function* () {
					const epoch = readValidationReportEpochFn();
					const project = yield* readProjectFx();
					const { text, reportJson } = yield* readProjectValidationFx(
						project,
						input,
					).pipe(Effect.provideService(EngineImage, image));
					if (reportJson === undefined) return text;
					const publication = yield* publishValidationReportFx({
						epoch,
						projectId: project.projectId,
						segment: `r-${project.revision}`,
						name: `Validation report for revision ${project.revision}`,
						text: reportJson,
					});
					return {
						content: [
							{
								type: "text" as const,
								text,
							},
						],
						structuredContent:
							"uri" in publication
								? {
										reportUri: publication.uri,
									}
								: {
										reportUnavailable: publication.unavailable,
									},
					};
				}),
			),
	);
}, Effect.uninterruptible);
