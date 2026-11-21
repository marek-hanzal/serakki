// long-file: 413 lines; one Atmosphere tool family: discovery, the read with its timeline and blocker projection, and token-guarded create, edit and delete share the input schemas, lookup and write helper.
import { GameClock } from "~/game-time/constant/GameClock";
import { Effect } from "effect";
import { match } from "ts-pattern";
import { z } from "zod";
import { readAtmosphereBackgroundsFn } from "~/atmosphere/fn/readAtmosphereBackgroundsFn";
import { AtmosphereLightingSchema } from "~/atmosphere/schema/AtmosphereLightingSchema";
import { AtmosphereSchema } from "~/atmosphere/schema/AtmosphereSchema";
import { createFuzzySearchFn } from "~/fuzzy-search/fn/createFuzzySearchFn";
import { readSingleLineValueFn } from "~/single-line-text/fn/readSingleLineValueFn";
import { serializeGameConfigFn } from "~/game-config/fn/serializeGameConfigFn";
import { formatGameTimeFn } from "~studio/game-time/fn/formatGameTimeFn";
import { formatDiagnosticPathFn } from "~studio/game-config-diagnostic/fn/formatDiagnosticPathFn";
import { readDiagnosticLocationFn } from "~studio/game-config-diagnostic/fn/readDiagnosticLocationFn";
import { IdSchema } from "~/game-value/schema/IdSchema";
import { OpaqueIdSchema } from "~/game-value/schema/OpaqueIdSchema";
import { readAtmosphereDeleteBlockersFn } from "~studio/atmosphere-authoring/fn/readAtmosphereDeleteBlockersFn";
import { createAtmosphereDraftFx } from "~studio/atmosphere-authoring/fx/createAtmosphereDraftFx";
import { StudioToolAnnotations } from "~studio/authoring-mcp/constant/StudioToolAnnotations";
import { formatMcpToolCallFn } from "~studio/authoring-mcp/fn/formatMcpToolCallFn";
import { readAuthoringTextResultFn } from "~studio/authoring-mcp/fn/readAuthoringTextResultFn";
import { readCollectionPageCallsFn } from "~studio/authoring-mcp/fn/readCollectionPageCallsFn";
import { readCollectionPageResultFn } from "~studio/authoring-mcp/fn/readCollectionPageResultFn";
import { readStaleCollectionPageResultFn } from "~studio/authoring-mcp/fn/readStaleCollectionPageResultFn";
import { readStaleProjectReadResultFn } from "~studio/authoring-mcp/fn/readStaleProjectReadResultFn";
import { commitProjectConfigFx } from "~studio/authoring-mcp/fx/commitProjectConfigFx";
import { createCatalogInputSchemaFx } from "~studio/authoring-mcp/fx/createCatalogInputSchemaFx";
import { parseToolInputJsonFx } from "~studio/authoring-mcp/fx/parseToolInputJsonFx";
import { resolveSchemaIdFx } from "~studio/authoring-mcp/fx/resolveSchemaIdFx";
import { CollectionPageTokenSchema } from "~studio/authoring-mcp/schema/CollectionPageTokenSchema";
import { JsonToolInputSchema } from "~studio/authoring-mcp/schema/JsonToolInputSchema";
import { ProjectDetailTokenSchema } from "~studio/authoring-mcp/schema/ProjectDetailTokenSchema";
import type { StudioMcpConfigTools } from "~studio/authoring-mcp/type/StudioMcpConfigTools";
import type { ProjectPayloadSchema } from "~studio/project-authoring/schema/ProjectPayloadSchema";
import type { ProjectRepository } from "~studio/project-authoring/service/ProjectRepository";

const AtmosphereCollectionInputSchema = z
	.object({
		token: CollectionPageTokenSchema,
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
		token: ProjectDetailTokenSchema,
		collection: AtmosphereCollectionInputSchema.pick({
			query: true,
			limit: true,
		})
			.optional()
			.describe("Original collection filters and limit for a stale Read restart."),
		atmosphereUid: IdSchema,
		format: z.enum([
			"text",
			"json",
		]),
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
		return `Atmosphere UID: ${uid}`;
	});
	server.registerTool(
		"atmosphere_collection",
		{
			annotations: StudioToolAnnotations.readOnly,
			description:
				"Find reusable Atmosphere UIDs, names, lighting modes and the current project token. Pass structuredContent.reads entries or previous/continue directly to callTool. Spaces reference complete definitions through atmosphereUid.",
			inputSchema: yield* createCatalogInputSchemaFx(AtmosphereCollectionInputSchema),
		},
		async (input) =>
			runToolFn(
				readProjectFx().pipe(
					Effect.map((project) => {
						const stale = readStaleCollectionPageResultFn(
							"atmosphere_collection",
							input,
							project.token,
						);
						if (stale !== undefined) return stale;
						const matches = createFuzzySearchFn({
							candidates: project.config.atmospheres.map((entry) => ({
								terms: [
									entry.uid,
									entry.title,
								],
								value: entry,
							})),
						})(input.query ?? "");
						const entries = matches.slice(
							(input.page - 1) * input.limit,
							input.page * input.limit,
						);
						const { calls: navigation, pageLines } = readCollectionPageCallsFn(
							"atmosphere_collection",
							input,
							project.token,
							Math.ceil(matches.length / input.limit),
						);
						const rows = entries.map((entry) => ({
							entry,
							read: {
								name: "atmosphere_read",
								arguments: {
									token: project.token,
									collection: {
										query: input.query?.trim(),
										limit: input.limit,
									},
									atmosphereUid: entry.uid,
									format: "json",
								},
							},
						}));
						const text = [
							`Token: ${project.token}`,
							`Atmospheres: ${project.config.atmospheres.length}; matched: ${matches.length}; page: ${input.page}; returned: ${entries.length}`,
							...rows.map(
								({ entry, read }) =>
									`- ${readSingleLineValueFn(entry.title)} [${readSingleLineValueFn(entry.uid)}] · ${entry.lighting.phases.length} timeline phases\n  Read: ${formatMcpToolCallFn(read)}`,
							),
							...pageLines,
						].join("\n");
						return readCollectionPageResultFn(
							text,
							project.token,
							navigation,
							entries.map(({ uid, title, lighting }) => ({
								uid,
								title,
								timelinePhases: lighting.phases.length,
							})),
							rows.map(({ read }) => read),
						);
					}),
				),
			),
	);
	server.registerTool(
		"atmosphere_read",
		{
			annotations: StudioToolAnnotations.readOnly,
			description:
				"Read one Atmosphere and the project token. Text lists timeline phases, the phases whose references block their removal, and deletion blockers with their owner UID; json returns {token,atmosphere}.",
			inputSchema: yield* createCatalogInputSchemaFx(AtmosphereReadInputSchema),
		},
		async ({ atmosphereUid, format, token, collection }) =>
			runToolFn(
				Effect.gen(function* () {
					const project = yield* readProjectFx();
					const stale = readStaleProjectReadResultFn(token, project.token, {
						name: "atmosphere_collection",
						arguments:
							collection === undefined
								? {
										query: atmosphereUid,
									}
								: {
										...collection,
										page: 1,
									},
					});
					if (stale !== undefined) return stale;
					const atmosphere = yield* readAtmosphereFx(project, atmosphereUid);
					if (format === "json")
						return readAuthoringTextResultFn(
							JSON.stringify({
								token: project.token,
								atmosphere,
							}),
							project.token,
						);
					const blockers =
						readAtmosphereDeleteBlockersFn(
							project.config,
							new Set([
								atmosphereUid,
							]),
						).get(atmosphereUid) ?? [];
					const referencedPhaseUids = [
						...readAtmosphereDeleteBlockersFn(
							project.config,
							new Set(atmosphere.lighting.phases.map(({ uid }) => uid)),
						).keys(),
					];
					const text = [
						`Atmosphere: ${readSingleLineValueFn(atmosphere.title)} [${readSingleLineValueFn(atmosphere.uid)}]`,
						`Token: ${project.token}`,
						`Timeline phases: ${atmosphere.lighting.phases.length}`,
						...atmosphere.lighting.phases.map(
							({ uid, title, timeOfDayMs, blend, frame }) =>
								`- ${readSingleLineValueFn(title)} [${readSingleLineValueFn(uid)}] · ${formatGameTimeFn(timeOfDayMs)} · blend ${formatGameTimeFn(blend.duration * GameClock.MinuteMs)} · Board AO ${frame.boardOcclusionColor ?? "#FFFFFF"}`,
						),
						`Referenced phases: ${referencedPhaseUids.length === 0 ? "none" : referencedPhaseUids.join(", ")}`,
						`Background period: ${atmosphere.lighting.backgroundPeriod ?? 0} game hours per repeat (0 stops drift; 24 is one tile per day)`,
						...readAtmosphereBackgroundsFn(atmosphere.lighting).map(
							({ background, path }) =>
								`Background ${path.join(".")}: ${background?.visible ? "visible" : "black"}; color ${background?.color ?? "#000000"}; Material ${readSingleLineValueFn(background?.materialUid ?? "none")}; mode ${background?.mode ?? "normal"}; image width ${background?.scale ?? 2} cells; Bloom ${background?.bloom ?? 0} × Material halos`,
						),
						`Deletion blockers: ${blockers.length}`,
						...blockers.map(({ path, message }) => {
							const owner = match(
								readDiagnosticLocationFn({
									config: project.config,
									path,
								}),
							)
								.with(
									{
										kind: "space",
									},
									({ space }) => `Space [${readSingleLineValueFn(space.uid)}] `,
								)
								.with(
									{
										kind: "item",
									},
									({ item }) => `Item [${readSingleLineValueFn(item.uid)}] `,
								)
								.otherwise(() => "");
							return `- ${owner}${formatDiagnosticPathFn(path)}: ${readSingleLineValueFn(message)}`;
						}),
					].join("\n");
					return readAuthoringTextResultFn(text, project.token);
				}),
			),
	);
	server.registerTool(
		"create_atmosphere",
		{
			annotations: StudioToolAnnotations.guardedCreate,
			description: `Create a reusable Atmosphere with a generated immutable UID using the token from atmosphere_collection. Optional lighting supplies a complete timeline; omission explicitly constructs the outdoor timeline preset. The success receipt includes atmosphereUid and token in structuredContent. Input schema: ${JSON.stringify(yield* resolveSchemaIdFx(CreateAtmosphereInputSchema))}.`,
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
								const text = yield* writeFx(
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
								return {
									content: [
										{
											type: "text" as const,
											text,
										},
									],
									structuredContent: {
										atmosphereUid: uid,
									},
								};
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
			description: `Edit an Atmosphere name and/or replace its complete lighting treatment using the current project token. Omitted fields are preserved. Keep existing phase UIDs when renaming or retiming them. Atmosphere Rules block removing referenced phases. Input schema: ${JSON.stringify(yield* resolveSchemaIdFx(EditAtmosphereInputSchema))}.`,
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
				"Delete an unreferenced Atmosphere using the current project token. Space assignments, Atmosphere Outcomes and Atmosphere Rules block deletion.",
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
