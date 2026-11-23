// long-file: 315 lines; one Atmosphere tool family: discovery, the read with its referenced-phase and blocker projection, and token-guarded create, edit and delete share the input schemas, lookup and write helper.
import { Effect } from "effect";
import { match } from "ts-pattern";
import { z } from "zod";
import { AtmosphereLightingSchema } from "~/atmosphere/schema/AtmosphereLightingSchema";
import { AtmosphereSchema } from "~/atmosphere/schema/AtmosphereSchema";
import { createFuzzySearchFn } from "~/fuzzy-search/fn/createFuzzySearchFn";
import { readSingleLineValueFn } from "~studio/single-line-text/fn/readSingleLineValueFn";
import { serializeGameConfigFn } from "~/game-config/fn/serializeGameConfigFn";
import { readDiagnosticLocationFn } from "~studio/game-config-diagnostic/fn/readDiagnosticLocationFn";
import { IdSchema } from "~/game-value/schema/IdSchema";
import { OpaqueIdSchema } from "~/game-value/schema/OpaqueIdSchema";
import { readAtmosphereDeleteBlockersFn } from "~studio/atmosphere-authoring/fn/readAtmosphereDeleteBlockersFn";
import { createAtmosphereDraftFx } from "~studio/atmosphere-authoring/fx/createAtmosphereDraftFx";
import { StudioToolAnnotations } from "~studio/authoring-mcp/constant/StudioToolAnnotations";
import { readCollectionPageFn } from "~studio/authoring-mcp/fn/readCollectionPageFn";
import { readMcpJsonResultFn } from "~studio/authoring-mcp/fn/readMcpJsonResultFn";
import { commitProjectConfigFx } from "~studio/authoring-mcp/fx/commitProjectConfigFx";
import { createCatalogInputSchemaFx } from "~studio/authoring-mcp/fx/createCatalogInputSchemaFx";
import { parseToolInputJsonFx } from "~studio/authoring-mcp/fx/parseToolInputJsonFx";
import { resolveSchemaIdFx } from "~studio/authoring-mcp/fx/resolveSchemaIdFx";
import { JsonToolInputSchema } from "~studio/authoring-mcp/schema/JsonToolInputSchema";
import type { StudioMcpConfigTools } from "~studio/authoring-mcp/type/StudioMcpConfigTools";
import type { ProjectPayloadSchema } from "~studio/project-authoring/schema/ProjectPayloadSchema";
import type { ProjectRepository } from "~studio/project-authoring/service/ProjectRepository";

const AtmosphereCollectionInputSchema = z
	.object({
		query: z.string().optional(),
		page: z.number().int().min(1).default(1),
		limit: z.number().int().min(1).max(100).default(25),
	})
	.strict()
	.meta({
		id: "urn:serakki:schema:mcp:atmosphere-collection-input",
	});
const AtmosphereReadInputSchema = z
	.object({
		atmosphereUid: IdSchema,
	})
	.strict()
	.meta({
		id: "urn:serakki:schema:mcp:atmosphere-read-input",
	});
const CreateAtmosphereInputSchema = z
	.object({
		token: OpaqueIdSchema,
		title: AtmosphereSchema.shape.title,
		lighting: AtmosphereLightingSchema.optional(),
	})
	.strict()
	.meta({
		id: "urn:serakki:schema:mcp:create-atmosphere-input",
	});
const EditAtmosphereInputSchema = z
	.object({
		token: OpaqueIdSchema,
		atmosphereUid: IdSchema,
		title: AtmosphereSchema.shape.title.optional(),
		lighting: AtmosphereLightingSchema.optional(),
	})
	.strict()
	.refine(
		(input) => input.title !== undefined || input.lighting !== undefined,
		"Provide title or lighting.",
	)
	.meta({
		id: "urn:serakki:schema:mcp:edit-atmosphere-input",
	});
const DeleteAtmosphereInputSchema = z
	.object({
		token: OpaqueIdSchema,
		atmosphereUid: IdSchema,
	})
	.strict()
	.meta({
		id: "urn:serakki:schema:mcp:delete-atmosphere-input",
	});

const readAtmosphereFx = Effect.fn("readMcpAtmosphereFx")(function* (
	project: ProjectPayloadSchema.Type,
	uid: number,
) {
	const atmosphere = project.config.atmospheres.find((entry) => entry.uid === uid);
	if (atmosphere === undefined)
		return yield* Effect.fail(
			new Error(
				`Atmosphere ${readSingleLineValueFn(uid)} does not exist. Read atmosphere_collection for available UIDs.`,
			),
		);
	return atmosphere;
});

/** Token-guarded definition authoring; Space references remain repository-owned. */
export const registerAtmosphereToolsFx = Effect.fn("registerAtmosphereToolsFx")(function* ({
	server,
	readProjectFx,
	writeProjectFx,
	notifyProjectChangedFn,
	runToolFn,
}: StudioMcpConfigTools) {
	const writeFx = Effect.fnUntraced(function* (
		project: ProjectPayloadSchema.Type,
		repository: ProjectRepository.Service,
		atmospheres: z.infer<typeof AtmosphereSchema>[],
		uid: number,
	) {
		yield* commitProjectConfigFx({
			config: {
				...serializeGameConfigFn(project.config),
				atmospheres,
			},
			notifyProjectChangedFn,
			project,
			repository,
		});
		return {
			atmosphereUid: uid,
		};
	});
	server.registerTool(
		"atmosphere_collection",
		{
			annotations: StudioToolAnnotations.readOnly,
			description:
				"Find reusable Atmospheres: {token,total,page,totalPages,next?,atmospheres:[{uid,title,timelinePhases}]}. Pass next directly to callTool for the following page. Spaces reference complete definitions through atmosphereUid.",
			inputSchema: yield* createCatalogInputSchemaFx(AtmosphereCollectionInputSchema),
		},
		async (input) =>
			runToolFn(
				readProjectFx().pipe(
					Effect.map((project) => {
						const { entries, page } = readCollectionPageFn(
							"atmosphere_collection",
							input,
							createFuzzySearchFn({
								candidates: project.config.atmospheres.map((entry) => ({
									terms: [
										entry.uid,
										entry.title,
									],
									value: entry,
								})),
							})(input.query ?? ""),
						);
						return readMcpJsonResultFn({
							token: project.token,
							...page,
							atmospheres: entries.map(({ uid, title, lighting }) => ({
								uid,
								title,
								timelinePhases: lighting.phases.length,
							})),
						});
					}),
				),
			),
	);
	server.registerTool(
		"atmosphere_read",
		{
			annotations: StudioToolAnnotations.readOnly,
			description:
				"Read one complete Atmosphere: {token,atmosphere,referencedPhaseUids,deletionBlockers:[{path,message,spaceUid?,itemUid?}]}. referencedPhaseUids are the phases whose references block their removal; deletionBlockers name the owning Space or Item.",
			inputSchema: yield* createCatalogInputSchemaFx(AtmosphereReadInputSchema),
		},
		async ({ atmosphereUid }) =>
			runToolFn(
				Effect.gen(function* () {
					const project = yield* readProjectFx();
					const atmosphere = yield* readAtmosphereFx(project, atmosphereUid);
					const blockers =
						readAtmosphereDeleteBlockersFn(
							project.config,
							new Set([
								atmosphereUid,
							]),
						).get(atmosphereUid) ?? [];
					return readMcpJsonResultFn({
						token: project.token,
						atmosphere,
						referencedPhaseUids: [
							...readAtmosphereDeleteBlockersFn(
								project.config,
								new Set(atmosphere.lighting.phases.map(({ uid }) => uid)),
							).keys(),
						],
						deletionBlockers: blockers.map(({ path, message }) => ({
							path,
							message,
							...match(
								readDiagnosticLocationFn({
									config: project.config,
									path,
								}),
							)
								.with(
									{
										kind: "space",
									},
									({ space }) => ({
										spaceUid: space.uid,
									}),
								)
								.with(
									{
										kind: "item",
									},
									({ item }) => ({
										itemUid: item.uid,
									}),
								)
								.otherwise(() => ({})),
						})),
					});
				}),
			),
	);
	server.registerTool(
		"create_atmosphere",
		{
			annotations: StudioToolAnnotations.guardedCreate,
			description: `Create a reusable Atmosphere with a generated immutable UID using the token from atmosphere_collection. Optional lighting supplies a complete timeline; omission explicitly constructs the outdoor timeline preset. Receipt {atmosphereUid,token}. Input schema: ${JSON.stringify(yield* resolveSchemaIdFx(CreateAtmosphereInputSchema))}.`,
			inputSchema: yield* createCatalogInputSchemaFx(JsonToolInputSchema),
		},
		async ({ input }) =>
			runToolFn(
				parseToolInputJsonFx(input, CreateAtmosphereInputSchema).pipe(
					Effect.flatMap(({ token, title, lighting }) =>
						writeProjectFx(token, (project, repository) =>
							Effect.gen(function* () {
								const draft = yield* createAtmosphereDraftFx({
									project,
									lighting,
								});
								const uid = draft.uid;
								return yield* writeFx(
									project,
									repository,
									[
										...project.config.atmospheres,
										{
											uid,
											title,
											lighting: draft.lighting,
										},
									],
									uid,
								);
							}),
						),
					),
				),
			),
	);
	server.registerTool(
		"edit_atmosphere",
		{
			annotations: StudioToolAnnotations.guardedReplace,
			description: `Edit an Atmosphere name and/or replace its complete lighting treatment using the current project token. Omitted fields are preserved. Keep existing phase UIDs when renaming or retiming them. Atmosphere Rules block removing referenced phases. Receipt {atmosphereUid,token}. Input schema: ${JSON.stringify(yield* resolveSchemaIdFx(EditAtmosphereInputSchema))}.`,
			inputSchema: yield* createCatalogInputSchemaFx(JsonToolInputSchema),
		},
		async ({ input }) =>
			runToolFn(
				parseToolInputJsonFx(input, EditAtmosphereInputSchema).pipe(
					Effect.flatMap(({ token, atmosphereUid, title, lighting }) =>
						writeProjectFx(token, (project, repository) =>
							Effect.gen(function* () {
								yield* readAtmosphereFx(project, atmosphereUid);
								return yield* writeFx(
									project,
									repository,
									project.config.atmospheres.map((entry) =>
										entry.uid === atmosphereUid
											? {
													...entry,
													title: title ?? entry.title,
													lighting: lighting ?? entry.lighting,
												}
											: entry,
									),
									atmosphereUid,
								);
							}),
						),
					),
				),
			),
	);
	server.registerTool(
		"delete_atmosphere",
		{
			annotations: StudioToolAnnotations.guardedReplace,
			description:
				"Delete an unreferenced Atmosphere using the current project token. Space assignments, Atmosphere Outcomes and Atmosphere Rules block deletion. Receipt {atmosphereUid,token}.",
			inputSchema: yield* createCatalogInputSchemaFx(DeleteAtmosphereInputSchema),
		},
		async ({ token, atmosphereUid }) =>
			runToolFn(
				writeProjectFx(token, (project, repository) =>
					Effect.gen(function* () {
						yield* readAtmosphereFx(project, atmosphereUid);
						return yield* writeFx(
							project,
							repository,
							project.config.atmospheres.filter(
								(entry) => entry.uid !== atmosphereUid,
							),
							atmosphereUid,
						);
					}),
				),
			),
	);
}, Effect.uninterruptible);
