// long-file: 650 lines; one MCP server factory: listener-lifetime capabilities and the per-request server, which owns open-project targeting (its read/write capabilities, project and refresh_project) and wires the tool families.
import { EngineImage } from "~/engine-worker/service/EngineImage";
import { readAuthoringTextResultFn } from "~studio/authoring-mcp/fn/readAuthoringTextResultFn";
import { formatMcpErrorFn } from "~studio/authoring-mcp/fn/formatMcpErrorFn";
import { McpReadSuggestionError } from "~studio/authoring-mcp/error/McpReadSuggestionError";
import { isMatching, match, P } from "ts-pattern";
import type { ProjectPayloadSchema } from "~studio/project-authoring/schema/ProjectPayloadSchema";
import type { StudioMcpProjectExecution } from "~studio/authoring-mcp/type/StudioMcpProjectExecution";
import type { StudioMcpRunPromiseFn } from "~studio/authoring-mcp/type/StudioMcpRunPromiseFn";
import { createCatalogInputSchemaFx } from "~studio/authoring-mcp/fx/createCatalogInputSchemaFx";
import { ProjectRepository } from "~studio/project-authoring/service/ProjectRepository";
import { ProjectRepositoryError } from "~studio/project-authoring/error/ProjectRepositoryError";
import { StudioToolAnnotations } from "~studio/authoring-mcp/constant/StudioToolAnnotations";
import { registerGraphToolsFx } from "~studio/authoring-mcp/fx/registerGraphToolsFx";
import { formatVersionFn } from "~studio/game-version/fn/formatVersionFn";
import { McpServer, type CallToolResult } from "@modelcontextprotocol/server";
import { Context, Effect, Semaphore } from "effect";
import { z } from "zod";
import { createKnowledgeFx } from "~studio/authoring-mcp/fx/createKnowledgeFx";

import { SerakkiAppVersion } from "~/application-version/constant/SerakkiAppVersion";

import type { OwnedStudioProjectRepository } from "~studio/project-authoring/type/OwnedStudioProjectRepository";
import { createProjectGraphFx } from "~studio/graph/fx/createProjectGraphFx";
import type { ProjectGraphSnapshot } from "~studio/graph/type/ProjectGraphSnapshot";
import { readSingleLineValueFn } from "~/game-config-diagnostic/fn/readSingleLineValueFn";
import { readCurrentProjectIdFx } from "~studio/authoring-mcp/fx/readCurrentProjectIdFx";
import { registerBoardToolsFx } from "~studio/authoring-mcp/fx/registerBoardToolsFx";
import { registerKnowledgeToolsFx } from "~studio/authoring-mcp/fx/registerKnowledgeToolsFx";
import { registerItemToolsFx } from "~studio/authoring-mcp/fx/registerItemToolsFx";
import { registerResourceToolsFx } from "~studio/authoring-mcp/fx/registerResourceToolsFx";
import { registerProjectConfigToolsFx } from "~studio/authoring-mcp/fx/registerProjectConfigToolsFx";
import { registerMaterialToolsFx } from "~studio/authoring-mcp/fx/registerMaterialToolsFx";
import { createMcpEvidenceFx } from "~studio/authoring-mcp/fx/createMcpEvidenceFx";
import { registerTranslationToolsFx } from "~studio/authoring-mcp/fx/registerTranslationToolsFx";
import { registerNoteToolsFx } from "~studio/authoring-mcp/fx/registerNoteToolsFx";
import { registerSpaceToolsFx } from "~studio/authoring-mcp/fx/registerSpaceToolsFx";
import { registerAtmosphereToolsFx } from "~studio/authoring-mcp/fx/registerAtmosphereToolsFx";
import { registerItemSectionToolsFx } from "~studio/authoring-mcp/fx/registerItemSectionToolsFx";
import { McpJsonInputError } from "~studio/authoring-mcp/error/McpJsonInputError";
import type { StudioMcpConfigTools } from "~studio/authoring-mcp/type/StudioMcpConfigTools";
import { McpInputLimits } from "~studio/authoring-mcp/constant/McpInputLimits";

const ProjectInputSchema = z.object({}).strict().meta({
	$id: "urn:serakki:schema:mcp:project-input",
	title: "Project tool input",
	description: "The project summary tool accepts no arguments.",
});

const RefreshProjectInputSchema = z.object({}).strict().meta({
	$id: "urn:serakki:schema:mcp:refresh-project-input",
	title: "Refresh project input",
	description: "Refresh the current Studio project from disk.",
});

const readToolFailureResultFn = (cause: unknown): CallToolResult => {
	const details = match(cause)
		.with(P.instanceOf(McpReadSuggestionError), ({ message, reads, matches }) => ({
			text: `Studio operation failed: ${message}`,
			structuredContent: {
				reads,
				...(matches === undefined
					? {}
					: {
							matches,
						}),
			},
		}))
		.with(P.instanceOf(McpJsonInputError), ({ message, details }) => ({
			text: message,
			structuredContent: details,
		}))
		.with(
			P.instanceOf(ProjectRepositoryError).and({
				reason: "snapshot-conflict",
			}),
			({ message }) => ({
				text: message,
				structuredContent: {
					code: "STALE_PROJECT_SNAPSHOT",
				},
			}),
		)
		.otherwise((cause) => ({
			text: `Studio operation failed: ${formatMcpErrorFn(cause)}`,
			structuredContent: undefined,
		}));
	return {
		isError: true,
		content: [
			{
				type: "text",
				text: details.text,
			},
		],
		...(details.structuredContent === undefined
			? {}
			: {
					structuredContent: details.structuredContent,
				}),
	};
};

const readProjectTextFn = (project: ProjectPayloadSchema.Type, root: string, token: string) => {
	return [
		`Title: ${readSingleLineValueFn(project.title)}`,
		`Project ID: ${readSingleLineValueFn(project.projectId)}`,
		`Source root: ${readSingleLineValueFn(root)}`,
		`Token: ${token}`,
		`Game ID: ${readSingleLineValueFn(project.config.meta.id)}`,
		`Game version: ${formatVersionFn(project.version)}`,
		`Default Space size: ${project.config.meta.defaultSpaceSize.width} × ${project.config.meta.defaultSpaceSize.height}`,
		`Hero image: ${readSingleLineValueFn(project.config.resources.hero)}`,
		`Items: ${project.config.itemById.size}`,
		`Resources: ${project.resources.length}`,
		`Spaces: ${project.config.spaces?.length ?? 0} (space_collection)`,
		`Atmospheres: ${project.config.atmospheres.length} (atmosphere_collection)`,
	].join("\n");
};

/** Creates the per-request server acquisition consumed by the MCP HTTP handler. */
export const createServerFx = Effect.fn("createServerFx")(
	({
		notifyProjectChangedFn,
		readProjectContextFn,
		readProjectContextEpochFn,
		registerBuildEvidenceFx,
		readPreviewFx,
		readAtlasFx,
		storeBoardScreenshotFn,
		readPreviewOriginFn,
		repository,
		boardCommandFx,
		refreshProjectFx,
		writeDownloadDiagnosticFx,
		runPromiseFn: runCallbackFn,
	}: StudioMcpProjectExecution & {
		readonly notifyProjectChangedFn: (projectId: string) => void;
		readonly readProjectContextFn: () => string | undefined;
		readonly readProjectContextEpochFn: () => number;
		readonly registerBuildEvidenceFx: createMcpEvidenceFx.Output["registerFx"];
		readonly readPreviewFx: registerResourceToolsFx.Props["readPreviewFx"];
		readonly readAtlasFx: registerResourceToolsFx.Props["readAtlasFx"];
		readonly storeBoardScreenshotFn: registerBoardToolsFx.Props["storeBoardScreenshotFn"];
		readonly readPreviewOriginFn: (requestInfo: Request | undefined) => string | undefined;
		readonly repository: OwnedStudioProjectRepository;
		readonly writeDownloadDiagnosticFx?: registerResourceToolsFx.Props["writeDownloadDiagnosticFx"];

		readonly runPromiseFn: StudioMcpRunPromiseFn;
	}) =>
		Effect.gen(function* () {
			// SDK callbacks retain this listener's canonical repository and construction host;
			// the outer callback runner still owns cancellation and close settlement.
			const image = yield* EngineImage;
			const callbackContext = Context.add(
				yield* Effect.context<never>(),
				ProjectRepository,
				repository,
			);
			const runPromiseFn = <Value, Error>(
				effect: Effect.Effect<Value, Error, ProjectRepository>,
				signal?: AbortSignal,
			) =>
				runCallbackFn(
					// Effect can evaluate synchronous work before its runtime checks RunOptions.signal.
					Effect.suspend(() =>
						signal?.aborted
							? Effect.interrupt
							: effect.pipe(Effect.provideContext(callbackContext)),
					),
					signal === undefined
						? undefined
						: {
								signal,
							},
				);
			// Schemas are statically registered by the imported tool owners. Capture once
			// per listener factory, not per request/server or across listener lifetimes.
			const schemas = yield* Effect.try({
				try: () => {
					// Registry names own schema identity across Electron and Start bundles.
					// Each ID emits one document; other instances reference that same document.
					const catalog = z.registry<{
						id?: string;
					}>();
					for (const [id, schema] of z.globalRegistry._idmap)
						catalog.add(schema, {
							id,
						});
					const references = new Proxy(catalog, {
						get(target, property, receiver) {
							if (property !== "get") return Reflect.get(target, property, receiver);
							return (schema: z.core.$ZodType) => {
								const id = z.globalRegistry.get(schema)?.id;
								return id !== undefined && target._idmap.has(id)
									? {
											id,
										}
									: undefined;
							};
						},
					});
					// External references carry registry IDs. Metadata keeps the authored
					// constraints and annotations without assigning IDs to individual instances.
					const metadata = new Proxy(z.globalRegistry, {
						get(target, property, receiver) {
							if (property !== "get") return Reflect.get(target, property, receiver);
							return (schema: z.core.$ZodType) => {
								const value = target.get(schema);
								if (value?.id === undefined) return value;
								const { id: _id, ...annotations } = value;
								return annotations;
							};
						},
					});
					return z.toJSONSchema(references, {
						io: "input",
						metadata,
						reused: "inline",
						target: "draft-2020-12",
						unrepresentable: "any",
					}).schemas;
				},
				catch: (cause) => cause,
			});
			const schemaResources = Object.keys(schemas).map((id) => ({
				id,
				uri: id.startsWith("urn:serakki:schema:")
					? id
					: `serakki://schema/${encodeURIComponent(id.toWellFormed())}`,
			}));
			const graph = yield* createProjectGraphFx();
			const validationReports = yield* createMcpEvidenceFx(
				"validation-report",
				readProjectContextFn,
				readProjectContextEpochFn,
			);
			const boardEvidence = yield* createMcpEvidenceFx(
				"board-evidence",
				readProjectContextFn,
				readProjectContextEpochFn,
			);
			const recipeEdits = yield* createMcpEvidenceFx(
				"recipe-edit",
				readProjectContextFn,
				readProjectContextEpochFn,
			);
			const knowledge = yield* createKnowledgeFx();
			const admission = yield* Semaphore.make(1);
			let accepted:
				| {
						readonly token: symbol;
						readonly snapshot: ProjectGraphSnapshot;
				  }
				| undefined;
			const readGraphFx = () =>
				admission.withPermits(1)(
					Effect.gen(function* () {
						const projectId = yield* readCurrentProjectIdFx(readProjectContextFn);
						const previous =
							accepted?.snapshot.projectId === projectId ? accepted : undefined;
						const next = yield* repository.readProjectSnapshotFx(
							projectId,
							previous?.token,
						);
						if (next === null)
							return yield* Effect.fail(
								new Error(
									`The open Studio project ${readSingleLineValueFn(projectId)} no longer exists.`,
								),
							);
						if (next.status === "unchanged") {
							if (previous !== undefined && next.token === previous.token)
								return previous.snapshot;
							return yield* Effect.die(
								"An unchanged repository snapshot requires its known publication token.",
							);
						}
						const snapshot = yield* graph.publishFx(next.project);
						accepted = {
							token: next.token,
							snapshot,
						};
						return snapshot;
					}),
				);
			// Schema Effects stay inside synchronous registration segments; restore only at
			// tool-family boundaries. Tool execution is independent.
			const createRequestServerFx = Effect.fn("createRequestServerFx")(
				(requestInfo: Request | undefined) =>
					Effect.uninterruptibleMask((restoreFx) =>
						Effect.gen(function* () {
							const requestOrigin = readPreviewOriginFn(requestInfo);
							// Only callers that pass the SDK request signal are cancellable; without it,
							// writes and invalidations settle on the listener runtime after disconnect.
							const runToolFn = async (
								effect: Effect.Effect<
									string | CallToolResult,
									unknown,
									ProjectRepository
								>,
								signal?: AbortSignal,
							) => {
								try {
									const result = await runPromiseFn(effect, signal);
									return typeof result === "string"
										? {
												content: [
													{
														type: "text" as const,
														text: result,
													},
												],
											}
										: result;
								} catch (cause) {
									if (signal?.aborted) throw cause;
									return readToolFailureResultFn(cause);
								}
							};
							const server = new McpServer(
								{
									name: "serakki-studio",
									version: SerakkiAppVersion,
								},
								{
									maxToolInputElements: McpInputLimits.toolElements,
									capabilities: {
										resources: {
											listChanged: false,
										},
									},
									instructions:
										"Find Studio workflows with knowledge_search. Use Read for a section and the Full topic resource for the guide. Read complete JSON schemas through MCP resources using the schema ID named by the tool. Use schema for text, pointers or reference expansion. Project tools target the open Studio project. Copy structuredContent.token from the preceding authoring read or successful write. Large writes accept serialized JSON in input.",
								},
							);
							const readProjectFx: StudioMcpConfigTools["readProjectFx"] = () =>
								Effect.gen(function* () {
									const projectId =
										yield* readCurrentProjectIdFx(readProjectContextFn);
									const snapshot =
										yield* repository.readProjectSnapshotFx(projectId);
									if (snapshot?.status !== "changed")
										return yield* Effect.fail(
											new Error(
												`The open Studio project ${readSingleLineValueFn(projectId)} no longer exists.`,
											),
										);
									return {
										...snapshot.project,
										token: snapshot.authoringToken,
									};
								});
							const readNotesFx: StudioMcpConfigTools["readNotesFx"] = () =>
								Effect.gen(function* () {
									const projectId =
										yield* readCurrentProjectIdFx(readProjectContextFn);
									const snapshot = yield* repository.readProjectSnapshotFx(
										projectId,
										undefined,
										true,
									);
									if (
										snapshot?.status !== "changed" ||
										snapshot.notes === undefined
									)
										return yield* Effect.fail(
											new Error(
												`The open Studio project ${readSingleLineValueFn(projectId)} no longer exists.`,
											),
										);
									return {
										project: snapshot.project,
										notes: snapshot.notes,
										token: snapshot.authoringToken,
									};
								});
							const writeProjectFx: StudioMcpConfigTools["writeProjectFx"] = (
								token,
								writeFx,
							) =>
								repository
									.writeProjectSnapshotFx({
										token,
										readProjectIdFn: readProjectContextFn,
										writeFx: (project) => writeFx(project, repository),
									})
									.pipe(
										Effect.map(({ value, token }) => {
											const result =
												typeof value === "string"
													? {
															content: [
																{
																	type: "text" as const,
																	text: value,
																},
															],
														}
													: value;
											return {
												...result,
												structuredContent: {
													status: "success",
													...(typeof result.structuredContent === "object"
														? result.structuredContent
														: undefined),
													token,
												},
											};
										}),
									);
							yield* restoreFx(
								registerBoardToolsFx({
									server,
									readProjectFx,
									boardCommandFx,
									readProjectContextEpochFn,
									publishBoardEvidenceFx: boardEvidence.publishFx,
									storeBoardScreenshotFn,
									requestOrigin,
									runPromiseFn,
								}),
							);
							yield* restoreFx(
								registerKnowledgeToolsFx({
									server,
									knowledge,
									schemas,
									schemaResources,
									runPromiseFn,
									runToolFn,
								}),
							);
							yield* restoreFx(
								registerItemToolsFx({
									server,
									readProjectFx,
									writeProjectFx,
									notifyProjectChangedFn,
									runToolFn,
								}),
							);
							yield* restoreFx(
								registerResourceToolsFx({
									server,
									readProjectFx,
									writeProjectFx,
									notifyProjectChangedFn,
									runToolFn,
									repository,
									readProjectContextFn,
									readPreviewFx,
									readAtlasFx,
									writeDownloadDiagnosticFx,
									requestOrigin,
									runPromiseFn,
								}),
							);
							yield* restoreFx(
								registerProjectConfigToolsFx({
									server,
									readProjectFx,
									writeProjectFx,
									notifyProjectChangedFn,
									runToolFn,
									publishValidationReportFx: validationReports.publishFx,
									readValidationReportEpochFn: readProjectContextEpochFn,
								}).pipe(Effect.provideService(EngineImage, image)),
							);
							yield* restoreFx(
								registerMaterialToolsFx({
									server,
									readProjectFx,
									writeProjectFx,
									notifyProjectChangedFn,
									runToolFn,
								}),
							);
							yield* validationReports.registerFx(server);
							yield* boardEvidence.registerFx(server);
							yield* registerBuildEvidenceFx(server);
							yield* restoreFx(
								registerTranslationToolsFx({
									notifyProjectChangedFn,
									readProjectFx,
									readNotesFx,
									writeProjectFx,
									repository,
									runToolFn,
									server,
								}),
							);
							yield* restoreFx(
								registerSpaceToolsFx({
									notifyProjectChangedFn,
									readProjectFx,
									readNotesFx,
									writeProjectFx,
									repository,
									runToolFn,
									server,
								}),
							);
							yield* restoreFx(
								registerAtmosphereToolsFx({
									notifyProjectChangedFn,
									readProjectFx,
									readNotesFx,
									writeProjectFx,
									repository,
									runToolFn,
									server,
								}),
							);
							server.registerTool(
								"project",
								{
									annotations: StudioToolAnnotations.readOnly,
									description:
										"Read the open project identity, canonical local source root, token, version, Board dimensions and collection sizes from one accepted native snapshot. Copy structuredContent.token directly into an authoring write. The root identifies the authoring directory, independently of the application/worktree running Studio. Does not switch projects.",
									inputSchema:
										yield* createCatalogInputSchemaFx(ProjectInputSchema),
								},
								async () =>
									runToolFn(
										Effect.gen(function* () {
											const projectId =
												yield* readCurrentProjectIdFx(readProjectContextFn);
											const snapshot =
												yield* repository.readProjectSnapshotFx(projectId);
											if (
												!isMatching(
													{
														status: "changed",
													},
													snapshot,
												)
											)
												return yield* Effect.fail(
													new Error(
														`The open Studio project ${readSingleLineValueFn(projectId)} no longer exists.`,
													),
												);
											return {
												content: [
													{
														type: "text" as const,
														text: readProjectTextFn(
															snapshot.project,
															snapshot.root,
															snapshot.authoringToken,
														),
													},
												],
												structuredContent: {
													projectId: snapshot.project.projectId,
													token: snapshot.authoringToken,
												},
											};
										}),
									),
							);
							server.registerTool(
								"refresh_project",
								{
									annotations: StudioToolAnnotations.replace,
									description:
										"Reload external file edits through Studio Refresh: discards unsaved drafts and resets Board even at unchanged revision. Preserve meta.id; finish external writes first. Navigation/replacement, unavailable renderer or invalid source reject. Success returns structuredContent.projectId and structuredContent.token for the refreshed publication.",
									inputSchema:
										yield* createCatalogInputSchemaFx(
											RefreshProjectInputSchema,
										),
								},
								async (_input, context) =>
									runToolFn(
										Effect.gen(function* () {
											const projectId =
												yield* readCurrentProjectIdFx(readProjectContextFn);
											if (refreshProjectFx === undefined)
												return yield* Effect.fail(
													new Error(
														"Studio Refresh is unavailable in this host.",
													),
												);
											const result = yield* refreshProjectFx(projectId);
											return readAuthoringTextResultFn(
												[
													"Refreshed project from disk.",
													`Project ID: ${readSingleLineValueFn(result.projectId)}`,
													`Revision: ${result.revision}`,
													`Items: ${result.itemCount}`,
													`Resources: ${result.resourceCount}`,
													`Token: ${result.token}`,
													"Unsaved drafts discarded; Board runtime reset.",
												].join("\n"),
												result.token,
												{
													projectId: result.projectId,
												},
											);
										}),
										context.mcpReq.signal,
									),
							);
							yield* restoreFx(
								registerNoteToolsFx({
									notifyProjectChangedFn,
									readNotesFx,
									repository,
									readProjectContextFn,
									readProjectContextEpochFn,
									runPromiseFn,
									writeProjectFx,

									runToolFn,
									server,
								}),
							);
							yield* restoreFx(
								registerItemSectionToolsFx({
									server,
									recipeEdits,
									readProjectContextEpochFn,
									readProjectFx,
									readNotesFx,
									writeProjectFx,
									repository,
									runToolFn,
									notifyProjectChangedFn,
								}),
							);
							yield* restoreFx(
								registerGraphToolsFx({
									server,
									readGraphFx,
									runToolFn,
								}),
							);
							return server;
						}),
					),
			);
			// The SDK's Promise factory shares the listener-owned runtime with tool callbacks.
			return {
				create: ({ requestInfo }: { readonly requestInfo?: Request }) =>
					runPromiseFn(createRequestServerFx(requestInfo), requestInfo?.signal),
			} as const;
		}),
);
