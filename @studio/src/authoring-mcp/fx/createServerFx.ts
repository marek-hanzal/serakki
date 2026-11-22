// long-file: 388 lines; one MCP server factory: listener-lifetime capabilities and the per-request server, which owns open-project targeting (its read/write capabilities, project and refresh_project) and wires the tool families.
import { EngineImage } from "~/engine-worker/service/EngineImage";
import { readMcpJsonResultFn } from "~studio/authoring-mcp/fn/readMcpJsonResultFn";
import { readToolFailureResultFn } from "~studio/authoring-mcp/fn/readToolFailureResultFn";
import type { StudioMcpProjectExecution } from "~studio/authoring-mcp/type/StudioMcpProjectExecution";
import type { StudioMcpRunPromiseFn } from "~studio/authoring-mcp/type/StudioMcpRunPromiseFn";
import { createCatalogInputSchemaFx } from "~studio/authoring-mcp/fx/createCatalogInputSchemaFx";
import { ProjectRepository } from "~studio/project-authoring/service/ProjectRepository";
import { StudioToolAnnotations } from "~studio/authoring-mcp/constant/StudioToolAnnotations";
import { formatVersionFn } from "~studio/game-version/fn/formatVersionFn";
import { McpServer, type CallToolResult } from "@modelcontextprotocol/server";
import { Context, Effect } from "effect";
import { z } from "zod";
import { createKnowledgeFx } from "~studio/authoring-mcp/fx/createKnowledgeFx";

import { SerakkiAppVersion } from "~/release/constant/SerakkiAppVersion";

import type { OwnedStudioProjectRepository } from "~studio/project-authoring/type/OwnedStudioProjectRepository";
import { readSingleLineValueFn } from "~/single-line-text/fn/readSingleLineValueFn";
import { readCurrentProjectIdFx } from "~studio/authoring-mcp/fx/readCurrentProjectIdFx";
import { registerBoardToolsFx } from "~studio/authoring-mcp/fx/registerBoardToolsFx";
import { registerKnowledgeToolsFx } from "~studio/authoring-mcp/fx/registerKnowledgeToolsFx";
import { registerItemToolsFx } from "~studio/authoring-mcp/fx/registerItemToolsFx";
import { registerResourceToolsFx } from "~studio/authoring-mcp/fx/registerResourceToolsFx";
import { registerProjectConfigToolsFx } from "~studio/authoring-mcp/fx/registerProjectConfigToolsFx";
import { registerMaterialToolsFx } from "~studio/authoring-mcp/fx/registerMaterialToolsFx";
import { registerTranslationToolsFx } from "~studio/authoring-mcp/fx/registerTranslationToolsFx";
import { registerSpaceToolsFx } from "~studio/authoring-mcp/fx/registerSpaceToolsFx";
import { registerAtmosphereToolsFx } from "~studio/authoring-mcp/fx/registerAtmosphereToolsFx";
import { registerItemSectionToolsFx } from "~studio/authoring-mcp/fx/registerItemSectionToolsFx";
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

/** Creates the per-request server acquisition consumed by the MCP HTTP handler. */
export const createServerFx = Effect.fn("createServerFx")(
	({
		notifyProjectChangedFn,
		readProjectContextFn,
		readPreviewFx,
		readAtlasFx,
		repository,
		boardCommandFx,
		refreshProjectFx,
		writeDownloadDiagnosticFx,
		runPromiseFn: runCallbackFn,
	}: StudioMcpProjectExecution & {
		readonly notifyProjectChangedFn: (projectId: string) => void;
		readonly readProjectContextFn: () => string | undefined;
		readonly readPreviewFx: registerResourceToolsFx.Props["readPreviewFx"];
		readonly readAtlasFx: registerResourceToolsFx.Props["readAtlasFx"];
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
			const knowledge = yield* createKnowledgeFx();
			// Schema Effects stay inside synchronous registration segments; restore only at
			// tool-family boundaries. Tool execution is independent.
			const createRequestServerFx = Effect.fn("createRequestServerFx")(() =>
				Effect.uninterruptibleMask((restoreFx) =>
					Effect.gen(function* () {
						// Only callers that pass the SDK request signal are cancellable; without it,
						// writes and invalidations settle on the listener runtime after disconnect.
						const runToolFn = async (
							effect: Effect.Effect<CallToolResult, unknown, ProjectRepository>,
							signal?: AbortSignal,
						) => {
							try {
								return await runPromiseFn(effect, signal);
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
									"Find Studio workflows with knowledge_search. Use Read for a section and the Full topic resource for the guide. Read JSON schemas with schema by the ID a tool names; pointer and resolveDepth narrow or expand it. Project tools target the open Studio project. Every result except knowledge Markdown is one compact JSON text; a failure is {error:{code,message}}. Copy token from the preceding authoring read or write receipt into the next write. Large writes accept serialized JSON in input.",
							},
						);
						const readProjectFx: StudioMcpConfigTools["readProjectFx"] = () =>
							Effect.gen(function* () {
								const projectId =
									yield* readCurrentProjectIdFx(readProjectContextFn);
								const snapshot = yield* repository.readProjectSnapshotFx(projectId);
								if (snapshot === null)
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
									Effect.map(({ value, token }) =>
										readMcpJsonResultFn({
											...value,
											token,
										}),
									),
								);
						yield* restoreFx(
							registerBoardToolsFx({
								server,
								readProjectFx,
								boardCommandFx,
								runPromiseFn,
							}),
						);
						yield* restoreFx(
							registerKnowledgeToolsFx({
								server,
								knowledge,
								schemas,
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
							}),
						);
						yield* restoreFx(
							registerProjectConfigToolsFx({
								server,
								readProjectFx,
								writeProjectFx,
								notifyProjectChangedFn,
								runToolFn,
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
						yield* restoreFx(
							registerTranslationToolsFx({
								notifyProjectChangedFn,
								readProjectFx,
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
									"Read {token,projectId,title,root,gameId,version,defaultSpaceSize,hero} and collection sizes from one accepted native snapshot. Copy token directly into an authoring write. root is the canonical local authoring directory, independent of the application/worktree running Studio. Does not switch projects.",
								inputSchema: yield* createCatalogInputSchemaFx(ProjectInputSchema),
							},
							async () =>
								runToolFn(
									Effect.gen(function* () {
										const projectId =
											yield* readCurrentProjectIdFx(readProjectContextFn);
										const snapshot =
											yield* repository.readProjectSnapshotFx(projectId);
										if (snapshot === null)
											return yield* Effect.fail(
												new Error(
													`The open Studio project ${readSingleLineValueFn(projectId)} no longer exists.`,
												),
											);
										const { project } = snapshot;
										return readMcpJsonResultFn({
											token: snapshot.authoringToken,
											projectId: project.projectId,
											title: project.title,
											root: snapshot.root,
											gameId: project.config.meta.id,
											version: formatVersionFn(project.version),
											defaultSpaceSize: project.config.meta.defaultSpaceSize,
											hero: project.config.resources.hero,
											items: project.config.itemById.size,
											resources: project.resources.length,
											spaces: project.config.spaces?.length ?? 0,
											atmospheres: project.config.atmospheres.length,
										});
									}),
								),
						);
						server.registerTool(
							"refresh_project",
							{
								annotations: StudioToolAnnotations.replace,
								description:
									"Reload external file edits through Studio Refresh: discards unsaved drafts and resets Board even at unchanged revision. Preserve meta.id; finish external writes first. Navigation/replacement, unavailable renderer or invalid source reject. Success returns {token,projectId} of the refreshed publication.",
								inputSchema:
									yield* createCatalogInputSchemaFx(RefreshProjectInputSchema),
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
										return readMcpJsonResultFn({
											token: result.token,
											projectId: result.projectId,
										});
									}),
									context.mcpReq.signal,
								),
						);
						yield* restoreFx(
							registerItemSectionToolsFx({
								server,
								readProjectFx,
								writeProjectFx,
								repository,
								runToolFn,
								notifyProjectChangedFn,
							}),
						);
						return server;
					}),
				),
			);
			// The SDK's Promise factory shares the listener-owned runtime with tool callbacks.
			return {
				create: ({ requestInfo }: { readonly requestInfo?: Request }) =>
					runPromiseFn(createRequestServerFx(), requestInfo?.signal),
			} as const;
		}),
);
