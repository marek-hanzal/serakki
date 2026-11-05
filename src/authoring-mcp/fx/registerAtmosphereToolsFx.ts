import { match } from "ts-pattern";
import { readAtmosphereBackgroundsFn } from "~/atmosphere/fn/readAtmosphereBackgroundsFn";
import { AtmosphereLightingSchema } from "~/atmosphere/schema/AtmosphereLightingSchema";
import { readAtmosphereRuleReferencesFn } from "~/atmosphere/fn/readAtmosphereRuleReferencesFn";
import { DefaultAtmosphereLighting } from "~/atmosphere/constant/DefaultAtmosphereLighting";
import { Effect } from "effect";
import { z } from "zod";
import { AtmosphereSchema } from "~/atmosphere/schema/AtmosphereSchema";
import { StudioToolAnnotations } from "~/authoring-mcp/constant/StudioToolAnnotations";
import { commitProjectConfigFx } from "~/authoring-mcp/fx/commitProjectConfigFx";
import { createCatalogInputSchemaFx } from "~/authoring-mcp/fx/createCatalogInputSchemaFx";
import { createFuzzySearchFn } from "~/fuzzy-search/fn/createFuzzySearchFn";
import { serializeGameConfigFn } from "~/game-config/fn/serializeGameConfigFn";
import { IdSchema } from "~/game-value/schema/IdSchema";
import { NonNegativeIntegerSchema } from "~/game-value/schema/NonNegativeIntegerSchema";
import type { ProjectPayloadSchema } from "~/project-authoring/schema/ProjectPayloadSchema";
import type { StudioMcpConfigTools } from "~/authoring-mcp/type/StudioMcpConfigTools";
import { RuntimeIdentityFx } from "~/runtime-identity/context/RuntimeIdentityFx";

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
		revision: NonNegativeIntegerSchema,
		title: AtmosphereSchema.shape.title,
		lighting: AtmosphereLightingSchema.optional(),
	})
	.strict()
	.meta({
		id: "urn:serakki:schema:mcp:create-atmosphere-input",
	});
const EditAtmosphereInputSchema = z
	.object({
		revision: NonNegativeIntegerSchema,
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
		revision: NonNegativeIntegerSchema,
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
				`Atmosphere ${uid} does not exist. Read atmosphere_collection for available UIDs.`,
			),
		);
	return atmosphere;
});

/** Revision-guarded definition authoring; Space references remain repository-owned. */
export const registerAtmosphereToolsFx = Effect.fn("registerAtmosphereToolsFx")(function* ({
	server,
	readProjectFx,
	repository,
	notifyProjectChangedFn,
	runToolFn,
}: StudioMcpConfigTools) {
	const writeFx = Effect.fnUntraced(function* (
		project: ProjectPayloadSchema.Type,
		revision: number,
		atmospheres: AtmosphereSchema.Type[],
		uid: string,
	) {
		const commit = yield* commitProjectConfigFx({
			config: {
				...serializeGameConfigFn(project.config),
				atmospheres,
			},
			notifyProjectChangedFn,
			project,
			repository,
			revision,
		});
		return `Atmosphere UID: ${uid}\nRevision: ${commit.revision}`;
	});
	server.registerTool(
		"atmosphere_collection",
		{
			annotations: StudioToolAnnotations.readOnly,
			description:
				"Find reusable Atmosphere UIDs, names, lighting modes and the current revision. Spaces reference complete definitions through atmosphereUid.",
			inputSchema: yield* createCatalogInputSchemaFx(AtmosphereCollectionInputSchema),
		},
		async (input) =>
			runToolFn(
				readProjectFx().pipe(
					Effect.map((project) => {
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
						return [
							`Revision: ${project.revision}`,
							`Atmospheres: ${project.config.atmospheres.length}; matched: ${matches.length}; page: ${input.page}; returned: ${entries.length}`,
							...entries.map(
								(entry) =>
									`- ${entry.title} [${entry.uid}] · ${entry.lighting.type}`,
							),
							...(input.page * input.limit < matches.length
								? [
										`Next page: ${input.page + 1}`,
									]
								: []),
						].join("\n");
					}),
				),
			),
	);
	server.registerTool(
		"atmosphere_read",
		{
			annotations: StudioToolAnnotations.readOnly,
			description:
				"Read one Atmosphere and revision. Text lists Space assignments and time-fact Rules using it; json returns {revision,atmosphere}.",
			inputSchema: yield* createCatalogInputSchemaFx(AtmosphereReadInputSchema),
		},
		async ({ atmosphereUid, format }) =>
			runToolFn(
				Effect.gen(function* () {
					const project = yield* readProjectFx();
					const atmosphere = yield* readAtmosphereFx(project, atmosphereUid);
					if (format === "json")
						return JSON.stringify({
							revision: project.revision,
							atmosphere,
						});
					const spaces = (project.config.spaces ?? []).filter(
						(entry) => entry.atmosphereUid === atmosphereUid,
					);
					const rules = readAtmosphereRuleReferencesFn(project.config, atmosphereUid);
					return [
						`Atmosphere: ${atmosphere.title} [${atmosphere.uid}]`,
						`Revision: ${project.revision}`,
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
								`Background ${path.join(".")}: ${background?.visible ? "visible" : "black"}; color ${background?.color ?? "#000000"}; Material ${background?.materialUid ?? "none"}; tile width ${background?.scale ?? 2} cells; Bloom ${background?.bloom ?? 0} × Material halos`,
						),
						`Spaces using this atmosphere: ${spaces.length}`,
						...spaces.map((entry) => `- ${entry.title} [${entry.uid}]`),
						`Time-fact Rules using this atmosphere: ${rules.length}`,
						...rules.map(
							(entry) =>
								`- ${entry.ownerKind} ${entry.ownerTitle} [${entry.ownerUid}], ${entry.ruleSetUid === undefined ? "Condition" : "Group"} ${entry.ruleSetTitle} [${entry.ruleSetUid ?? entry.conditionUid}], Rule ${entry.ruleIndex + 1}`,
						),
					].join("\n");
				}),
			),
	);
	server.registerTool(
		"create_atmosphere",
		{
			annotations: StudioToolAnnotations.guardedCreate,
			description:
				"Create a reusable Atmosphere with a generated immutable UID. Optional lighting supplies a complete off/fixed/cycle treatment; omission explicitly constructs the outdoor day/night creation preset.",
			inputSchema: yield* createCatalogInputSchemaFx(CreateAtmosphereInputSchema),
		},
		async ({ revision, title, lighting }) =>
			runToolFn(
				Effect.gen(function* () {
					const project = yield* readProjectFx();
					const uid = yield* yield* RuntimeIdentityFx;
					return yield* writeFx(
						project,
						revision,
						[
							...project.config.atmospheres,
							{
								uid,
								title,
								lighting: lighting ?? structuredClone(DefaultAtmosphereLighting),
							},
						],
						uid,
					);
				}),
			),
	);
	server.registerTool(
		"edit_atmosphere",
		{
			annotations: StudioToolAnnotations.guardedReplace,
			description:
				"Edit an Atmosphere name and/or replace its complete lighting treatment at the current revision. Omitted fields are preserved; UID and Space assignments stay unchanged.",
			inputSchema: yield* createCatalogInputSchemaFx(EditAtmosphereInputSchema),
		},
		async ({ revision, atmosphereUid, title, lighting }) =>
			runToolFn(
				Effect.gen(function* () {
					const project = yield* readProjectFx();
					yield* readAtmosphereFx(project, atmosphereUid);
					return yield* writeFx(
						project,
						revision,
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
	);
	server.registerTool(
		"delete_atmosphere",
		{
			annotations: StudioToolAnnotations.guardedReplace,
			description:
				"Delete an unreferenced Atmosphere at the current revision. Space assignments and time-fact Rule references block deletion; no cascade or automatic reassignment.",
			inputSchema: yield* createCatalogInputSchemaFx(DeleteAtmosphereInputSchema),
		},
		async ({ revision, atmosphereUid }) =>
			runToolFn(
				Effect.gen(function* () {
					const project = yield* readProjectFx();
					yield* readAtmosphereFx(project, atmosphereUid);
					return yield* writeFx(
						project,
						revision,
						project.config.atmospheres.filter((entry) => entry.uid !== atmosphereUid),
						atmosphereUid,
					);
				}),
			),
	);
}, Effect.uninterruptible);
