import { readStaleProjectReadResultFn } from "~/authoring-mcp/fn/readStaleProjectReadResultFn";
import { ProjectDetailTokenSchema } from "~/authoring-mcp/schema/ProjectDetailTokenSchema";
import { readStaleCollectionPageResultFn } from "~/authoring-mcp/fn/readStaleCollectionPageResultFn";
import { CollectionPageTokenSchema } from "~/authoring-mcp/schema/CollectionPageTokenSchema";
import { formatMcpToolCallFn } from "~/authoring-mcp/fn/formatMcpToolCallFn";
import { match } from "ts-pattern";
import { readAtmosphereBackgroundsFn } from "~/atmosphere/fn/readAtmosphereBackgroundsFn";
import { AtmosphereLightingSchema } from "~/atmosphere/schema/AtmosphereLightingSchema";
import { readAtmosphereRuleReferencesFn } from "~/atmosphere/fn/readAtmosphereRuleReferencesFn";
import { DefaultAtmosphereLighting } from "~/atmosphere/constant/DefaultAtmosphereLighting";
import { Effect } from "effect";
import { z } from "zod";
import { AtmosphereSchema } from "~/atmosphere/schema/AtmosphereSchema";
import { StudioToolAnnotations } from "~/authoring-mcp/constant/StudioToolAnnotations";
import { readCollectionPageCallsFn } from "~/authoring-mcp/fn/readCollectionPageCallsFn";
import { readSingleLineValueFn } from "~/game-config-diagnostic/fn/readSingleLineValueFn";
import { commitProjectConfigFx } from "~/authoring-mcp/fx/commitProjectConfigFx";
import { createCatalogInputSchemaFx } from "~/authoring-mcp/fx/createCatalogInputSchemaFx";
import { parseToolInputJsonFx } from "~/authoring-mcp/fx/parseToolInputJsonFx";
import { resolveSchemaIdFx } from "~/authoring-mcp/fx/resolveSchemaIdFx";
import { JsonToolInputSchema } from "~/authoring-mcp/schema/JsonToolInputSchema";
import { createFuzzySearchFn } from "~/fuzzy-search/fn/createFuzzySearchFn";
import { serializeGameConfigFn } from "~/game-config/fn/serializeGameConfigFn";
import { IdSchema } from "~/game-value/schema/IdSchema";
import type { ProjectRepository } from "~/project-authoring/service/ProjectRepository";
import type { ProjectPayloadSchema } from "~/project-authoring/schema/ProjectPayloadSchema";
import type { StudioMcpConfigTools } from "~/authoring-mcp/type/StudioMcpConfigTools";
import { RuntimeIdentityFx } from "~/runtime-identity/context/RuntimeIdentityFx";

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
		token: IdSchema,
		title: AtmosphereSchema.shape.title,
		lighting: AtmosphereLightingSchema.optional(),
	})
	.strict()
	.meta({
		id: "urn:serakki:schema:mcp:create-atmosphere-input",
	});
const EditAtmosphereInputSchema = z
	.object({
		token: IdSchema,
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
		token: IdSchema,
		atmosphereUid: IdSchema,
	})
	.strict()
	.meta({
		id: "urn:serakki:schema:mcp:delete-atmosphere-input",
	});

const readAtmosphereFx = Effect.fn("readMcpAtmosphereFx")(function* (
	project: ProjectPayloadSchema.Type,
	uid: string,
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
		atmospheres: AtmosphereSchema.Type[],
		uid: string,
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
						const { previous, continue: next } = navigation;
						const rows = entries.map((entry) => ({
							entry,
							read: {
								name: "atmosphere_read",
								arguments: {
									token: project.token,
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
									`- ${readSingleLineValueFn(entry.title)} [${readSingleLineValueFn(entry.uid)}] · ${entry.lighting.type}\n  Read: ${formatMcpToolCallFn(read)}`,
							),
							...pageLines,
						].join("\n");
						if (rows.length === 0 && previous === undefined && next === undefined)
							return text;
						return {
							content: [
								{
									type: "text" as const,
									text,
								},
							],
							structuredContent: {
								...navigation,
								...(rows.length === 0
									? {}
									: {
											reads: rows.map(({ read }) => read),
										}),
							},
						};
					}),
				),
			),
	);
	server.registerTool(
		"atmosphere_read",
		{
			annotations: StudioToolAnnotations.readOnly,
			description:
				"Read one Atmosphere and the project token. Text lists Space assignments and time-fact Rules using it; json returns {token,atmosphere}.",
			inputSchema: yield* createCatalogInputSchemaFx(AtmosphereReadInputSchema),
		},
		async ({ atmosphereUid, format, token }) =>
			runToolFn(
				Effect.gen(function* () {
					const project = yield* readProjectFx();
					const stale = readStaleProjectReadResultFn(token, project.token, {
						name: "atmosphere_collection",
						arguments: {
							query: atmosphereUid,
						},
					});
					if (stale !== undefined) return stale;
					const atmosphere = yield* readAtmosphereFx(project, atmosphereUid);
					if (format === "json")
						return JSON.stringify({
							token: project.token,
							atmosphere,
						});
					const spaces = (project.config.spaces ?? []).filter(
						(entry) => entry.atmosphereUid === atmosphereUid,
					);
					const rules = readAtmosphereRuleReferencesFn(project.config, atmosphereUid);
					return [
						`Atmosphere: ${readSingleLineValueFn(atmosphere.title)} [${readSingleLineValueFn(atmosphere.uid)}]`,
						`Token: ${project.token}`,
						`Lighting: ${atmosphere.lighting.type}`,
						...match(atmosphere.lighting)
							.with(
								{
									type: "off",
								},
								(lighting) => [
									`Board AO: ${lighting.boardOcclusionColor ?? "#FFFFFF"} (white disables)`,
								],
							)
							.with(
								{
									type: "fixed",
								},
								(lighting) => [
									`Board AO: ${lighting.frame.boardOcclusionColor ?? "#FFFFFF"} (white disables)`,
								],
							)
							.with(
								{
									type: "cycle",
								},
								(lighting) =>
									(
										[
											"dawn",
											"day",
											"noon",
											"dusk",
											"night",
											"midnight",
										] as const
									).map(
										(phase) =>
											`Board AO ${phase}: ${lighting[phase].boardOcclusionColor ?? "#FFFFFF"}`,
									),
							)
							.exhaustive(),
						`Background period: ${atmosphere.lighting.backgroundPeriod ?? 0} game hours per repeat (0 stops drift; 24 is one tile per day)`,
						...readAtmosphereBackgroundsFn(atmosphere.lighting).map(
							({ background, path }) =>
								`Background ${path.join(".")}: ${background?.visible ? "visible" : "black"}; color ${background?.color ?? "#000000"}; Material ${readSingleLineValueFn(background?.materialUid ?? "none")}; tile width ${background?.scale ?? 2} cells; Bloom ${background?.bloom ?? 0} × Material halos`,
						),
						`Spaces using this atmosphere: ${spaces.length}`,
						...spaces.map(
							(entry) =>
								`- ${readSingleLineValueFn(entry.title)} [${readSingleLineValueFn(entry.uid)}]`,
						),
						`Time-fact Rules using this atmosphere: ${rules.length}`,
						...rules.map(
							(entry) =>
								`- ${entry.ownerKind} ${readSingleLineValueFn(entry.ownerTitle)} [${readSingleLineValueFn(entry.ownerUid)}], ${entry.ruleSetUid === undefined ? "Condition" : "Group"} ${readSingleLineValueFn(entry.ruleSetTitle)} [${readSingleLineValueFn(entry.ruleSetUid ?? entry.conditionUid)}], Rule ${entry.ruleIndex + 1}`,
						),
					].join("\n");
				}),
			),
	);
	server.registerTool(
		"create_atmosphere",
		{
			annotations: StudioToolAnnotations.guardedCreate,
			description: `Create a reusable Atmosphere with a generated immutable UID using the token from atmosphere_collection. Optional lighting supplies a complete off/fixed/cycle treatment; omission explicitly constructs the outdoor day/night creation preset. The success receipt includes atmosphereUid and token in structuredContent. Input schema: ${JSON.stringify(yield* resolveSchemaIdFx(CreateAtmosphereInputSchema))}.`,
			inputSchema: yield* createCatalogInputSchemaFx(JsonToolInputSchema),
		},
		async ({ input }) =>
			runToolFn(
				parseToolInputJsonFx(input, CreateAtmosphereInputSchema).pipe(
					Effect.flatMap(({ token, title, lighting }) =>
						writeProjectFx(token, (project, repository) =>
							Effect.gen(function* () {
								const uid = yield* yield* RuntimeIdentityFx;
								const text = yield* writeFx(
									project,
									repository,
									[
										...project.config.atmospheres,
										{
											uid,
											title,
											lighting:
												lighting ??
												structuredClone(DefaultAtmosphereLighting),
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
			description: `Edit an Atmosphere name and/or replace its complete lighting treatment using the current project token. Omitted fields are preserved; UID and Space assignments stay unchanged. Input schema: ${JSON.stringify(yield* resolveSchemaIdFx(EditAtmosphereInputSchema))}.`,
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
				"Delete an unreferenced Atmosphere using the current project token. Space assignments and time-fact Rule references block deletion; no cascade or automatic reassignment.",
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
