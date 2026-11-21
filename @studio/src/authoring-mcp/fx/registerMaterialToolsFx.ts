import { Effect } from "effect";
import { serializeGameConfigFn } from "~studio/game-config/fn/serializeGameConfigFn";
import { readSingleLineValueFn } from "~/single-line-text/fn/readSingleLineValueFn";
import { IdSchema } from "~/game-value/schema/IdSchema";
import { StudioToolAnnotations } from "~studio/authoring-mcp/constant/StudioToolAnnotations";
import { commitProjectConfigFx } from "~studio/authoring-mcp/fx/commitProjectConfigFx";
import { createCatalogInputSchemaFx } from "~studio/authoring-mcp/fx/createCatalogInputSchemaFx";
import { parseToolInputJsonFx } from "~studio/authoring-mcp/fx/parseToolInputJsonFx";
import { resolveSchemaIdFx } from "~studio/authoring-mcp/fx/resolveSchemaIdFx";
import { CreateMaterialsInputSchema } from "~studio/authoring-mcp/schema/CreateMaterialsInputSchema";
import { EditMaterialInputSchema } from "~studio/authoring-mcp/schema/EditMaterialInputSchema";
import { JsonToolInputSchema } from "~studio/authoring-mcp/schema/JsonToolInputSchema";
import type { StudioMcpConfigTools } from "~studio/authoring-mcp/type/StudioMcpConfigTools";
import { readProjectOwnedUidsFn } from "~studio/game-config-source/fn/readProjectOwnedUidsFn";
import { allocateProjectUidFx } from "~studio/project-authoring/fx/allocateProjectUidFx";
import type { ProjectPayloadSchema } from "~studio/project-authoring/schema/ProjectPayloadSchema";
import { z } from "zod";

const MaterialReadInputSchema = z
	.strictObject({
		materialUid: IdSchema.describe("The exact Material UID."),
	})
	.meta({
		id: "urn:serakki:schema:mcp:material-read-input",
		title: "Read one Material",
		description: "Read one existing Material by its exact UID.",
	});

const readMaterialFx = Effect.fn("readMcpMaterialFx")(function* (
	project: ProjectPayloadSchema.Type,
	materialUid: number,
) {
	const material = project.config.materials.find(({ uid }) => uid === materialUid);
	if (material === undefined)
		return yield* Effect.fail(
			new Error(`Material ${readSingleLineValueFn(materialUid)} does not exist.`),
		);
	return material;
});

/** Material read, atomic batch creation and replacement through the project config commit. */
export const registerMaterialToolsFx = Effect.fn("registerMaterialToolsFx")(function* ({
	server,
	readProjectFx,
	writeProjectFx,
	notifyProjectChangedFn,
	runToolFn,
}: Pick<
	StudioMcpConfigTools,
	"server" | "readProjectFx" | "writeProjectFx" | "notifyProjectChangedFn" | "runToolFn"
>) {
	const createMaterialsInputSchemaId = yield* resolveSchemaIdFx(CreateMaterialsInputSchema);
	const editMaterialInputSchemaId = yield* resolveSchemaIdFx(EditMaterialInputSchema);
	server.registerTool(
		"material_read",
		{
			annotations: StudioToolAnnotations.readOnly,
			description:
				"Read one authored Material by exact UID. The {token,material} result can be edited and passed to edit_material. Generated bake data is omitted.",
			inputSchema: yield* createCatalogInputSchemaFx(MaterialReadInputSchema),
		},
		async ({ materialUid }) =>
			runToolFn(
				Effect.gen(function* () {
					const project = yield* readProjectFx();
					const { baked: _baked, ...material } = yield* readMaterialFx(
						project,
						materialUid,
					);
					const result = {
						token: project.token,
						material,
					};
					return {
						content: [
							{
								type: "text",
								text: JSON.stringify(result),
							},
						],
						structuredContent: result,
					};
				}),
			),
	);
	server.registerTool(
		"create_materials",
		{
			annotations: StudioToolAnnotations.guardedCreate,
			description: `Create 1–20 Materials atomically from imported Artwork UIDs. Omit uid/baked; Studio generates them. Preserves existing Materials and Items. Receipt materialUids follows request order; copy its token for assignment or edit_material. Input schema: ${JSON.stringify(createMaterialsInputSchemaId)}.`,
			inputSchema: yield* createCatalogInputSchemaFx(JsonToolInputSchema),
		},
		async ({ input }) =>
			runToolFn(
				parseToolInputJsonFx(input, CreateMaterialsInputSchema).pipe(
					Effect.flatMap(({ token, materials }) =>
						writeProjectFx(token, (project, repository) =>
							Effect.gen(function* () {
								const occupied = new Set(
									readProjectOwnedUidsFn(
										project.config,
										project.resources.map(({ uid }) => uid),
									),
								);
								const created = yield* Effect.forEach(materials, (material) =>
									Effect.gen(function* () {
										const uid = yield* allocateProjectUidFx(occupied);
										occupied.add(uid);
										return {
											...material,
											uid,
										};
									}),
								);
								yield* commitProjectConfigFx({
									config: {
										...serializeGameConfigFn(project.config),
										materials: [
											...project.config.materials,
											...created,
										],
									},
									project,
									repository,
									notifyProjectChangedFn,
								});
								return {
									content: [
										{
											type: "text" as const,
											text: `Created ${created.length} Materials. UIDs in structuredContent.materialUids follow request order.`,
										},
									],
									structuredContent: {
										materialUids: created.map(({ uid }) => uid),
									},
								};
							}),
						),
					),
				),
			),
	);
	server.registerTool(
		"edit_material",
		{
			annotations: StudioToolAnnotations.guardedReplace,
			description: `Replace one existing Material using {token,material} from material_read. Omitted optional channels are disabled. Input schema: ${JSON.stringify(editMaterialInputSchemaId)}.`,
			inputSchema: yield* createCatalogInputSchemaFx(JsonToolInputSchema),
		},
		async ({ input }) =>
			runToolFn(
				parseToolInputJsonFx(input, EditMaterialInputSchema).pipe(
					Effect.flatMap(({ token, material }) =>
						writeProjectFx(token, (project, repository) =>
							Effect.gen(function* () {
								const previous = yield* readMaterialFx(project, material.uid);
								yield* commitProjectConfigFx({
									config: {
										...serializeGameConfigFn(project.config),
										materials: project.config.materials.map((entry) =>
											entry === previous ? material : entry,
										),
									},
									notifyProjectChangedFn,
									project,
									repository,
								});
								return {
									content: [
										{
											type: "text",
											text: `Edited Material ${readSingleLineValueFn(material.uid)}.`,
										},
									],
									structuredContent: {
										materialUid: material.uid,
									},
								};
							}),
						),
					),
				),
			),
	);
}, Effect.uninterruptible);
