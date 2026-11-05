import { isMatching, match, P } from "ts-pattern";
import { schemaDetailResolveDepthLimit } from "~/authoring-mcp/constant/schemaDetailResolveDepthLimit";
import type { ProjectPayloadSchema } from "~/project-authoring/schema/ProjectPayloadSchema";
import type { StudioMcpProjectExecution } from "~/authoring-mcp/type/StudioMcpProjectExecution";
import { createCatalogInputSchemaFx } from "~/authoring-mcp/fx/createCatalogInputSchemaFx";
import { BoardCommandRequestFailureSchema } from "~/studio-board/schema/BoardCommandRequestFailureSchema";
import { BoardCommandStepSchema } from "~/studio-board/schema/BoardCommandStepSchema";
import { BoardLineStatusSchema } from "~/studio-board/schema/BoardLineStatusSchema";
import { RuntimeInstancesInputSchema } from "~/authoring-mcp/schema/RuntimeInstancesInputSchema";
import { ProjectRepository } from "~/project-authoring/service/ProjectRepository";
import { ProjectRepositoryError } from "~/project-authoring/error/ProjectRepositoryError";
import { StudioToolAnnotations } from "~/authoring-mcp/constant/StudioToolAnnotations";
import { registerGraphToolsFx } from "~/authoring-mcp/fx/registerGraphToolsFx";
import { registerSqlToolsFx } from "~/authoring-mcp/fx/registerSqlToolsFx";
import { createNodeProjectSqlFx } from "~/project-sql/fx/createNodeProjectSqlFx";
import type { ProjectSql } from "~/project-sql/type/ProjectSql";
import { formatVersionFn } from "~/game-version/fn/formatVersionFn";
import { createItemMutationResultFn } from "~/authoring-mcp/fn/createItemMutationResultFn";
// Register the output-only receipt for schema discovery; no tool input imports it.
import "~/authoring-mcp/schema/ItemMutationReceiptSchema";
import { McpServer, type CallToolResult } from "@modelcontextprotocol/server";
import { Context, Effect, Semaphore } from "effect";
import { z } from "zod";
import { KnowledgeInputSchema } from "~/authoring-mcp/schema/KnowledgeInputSchema";
import { KnowledgeSearchInputSchema } from "~/authoring-mcp/schema/KnowledgeSearchInputSchema";
import { createKnowledgeFx } from "~/authoring-mcp/fx/createKnowledgeFx";

import { SerakkiAppVersion } from "~shared/SerakkiAppMetadata";

import type { OwnedStudioProjectRepository } from "~/project-authoring/type/OwnedStudioProjectRepository";
import { IdSchema } from "~/game-value/schema/IdSchema";
import { ResourceMetadataSchema } from "~/game-config-resource/schema/ResourceMetadataSchema";
import { NonNegativeIntegerSchema } from "~/game-value/schema/NonNegativeIntegerSchema";
import type { LineSchema } from "~/production-line/schema/LineSchema";
import { ArtworkCollectionInputSchema } from "~/authoring-mcp/schema/ArtworkCollectionInputSchema";
import type { readArtworkPreviewFx } from "~/authoring-mcp/fx/readArtworkPreviewFx";
import type { readArtworkAtlasFx } from "~/authoring-mcp/fx/readArtworkAtlasFx";
import { ArtworkAtlasInputSchema } from "~/authoring-mcp/schema/ArtworkAtlasInputSchema";
import { ArtworkImportInputSchema } from "~/authoring-mcp/schema/ArtworkImportInputSchema";
import { importStudioRemoteArtworkFx } from "~/resource-authoring/fx/importStudioRemoteArtworkFx";
import { downloadStudioArtworkFileFx } from "~/resource-authoring/fx/downloadStudioArtworkFileFx";
import { createProjectGraphFx } from "~/graph/fx/createProjectGraphFx";
import { GraphQueryError } from "~/graph/error/GraphQueryError";
import type { ProjectGraphSnapshot } from "~/graph/type/ProjectGraphSnapshot";
import { BoardCommandSchema } from "~/authoring-mcp/schema/BoardCommandSchema";
import type { BoardCommandBatchResultSchema } from "~/studio-board/schema/BoardCommandBatchResultSchema";
import { CreateItemInputSchema } from "~/authoring-mcp/schema/CreateItemInputSchema";
import { EditItemLinesInputSchema } from "~/authoring-mcp/schema/EditItemLinesInputSchema";
import { editLinesFx } from "~/item-authoring/fx/editLinesFx";
import { patchItemsFx } from "~/item-authoring/fx/patchItemsFx";
import { EditItemsInputSchema } from "~/authoring-mcp/schema/EditItemsInputSchema";
import { EditItemInputSchema } from "~/authoring-mcp/schema/EditItemInputSchema";
import { CreateItemLineInputSchema } from "~/authoring-mcp/schema/CreateItemLineInputSchema";
import { DeleteItemLineInputSchema } from "~/authoring-mcp/schema/DeleteItemLineInputSchema";
import { ReplaceItemLineInputSchema } from "~/authoring-mcp/schema/ReplaceItemLineInputSchema";
import { ItemCollectionInputSchema } from "~/authoring-mcp/schema/ItemCollectionInputSchema";
import { JsonToolInputSchema } from "~/authoring-mcp/schema/JsonToolInputSchema";
import { createItemFx } from "~/authoring-mcp/fx/createItemFx";
import { editItemFx } from "~/authoring-mcp/fx/editItemFx";
import { orderLinesFx } from "~/item-authoring/fx/orderLinesFx";
import { ItemLineOrderInputSchema } from "~/authoring-mcp/schema/ItemLineOrderInputSchema";
import { notifyProjectChangedFx } from "~/authoring-mcp/fx/notifyProjectChangedFx";
import { mutateItemLineFx } from "~/authoring-mcp/fx/mutateItemLineFx";
import { readArtworkCollectionTextFn } from "~/authoring-mcp/fn/readArtworkCollectionTextFn";
import { readItemCollectionTextFn } from "~/authoring-mcp/fn/readItemCollectionTextFn";
import { readSchemaDetailTextFx } from "~/authoring-mcp/fx/readSchemaDetailTextFx";
import { registerGameplayDesignToolsFx } from "~/authoring-mcp/fx/registerGameplayDesignToolsFx";
import { registerTranslationToolsFx } from "~/authoring-mcp/fx/registerTranslationToolsFx";
import { registerNoteToolsFx } from "~/authoring-mcp/fx/registerNoteToolsFx";
import { registerSpaceToolsFx } from "~/authoring-mcp/fx/registerSpaceToolsFx";
import { registerAtmosphereToolsFx } from "~/authoring-mcp/fx/registerAtmosphereToolsFx";
import { registerItemSectionToolsFx } from "~/authoring-mcp/fx/registerItemSectionToolsFx";
import { resolveSchemaIdFx } from "~/authoring-mcp/fx/resolveSchemaIdFx";
import { parseToolInputJsonFx } from "~/authoring-mcp/fx/parseToolInputJsonFx";
import { McpInputLimits } from "~/authoring-mcp/constant/McpInputLimits";

const ProjectInputSchema = z.object({}).strict().meta({
	$id: "urn:serakki:schema:mcp:project-input",
	title: "Project tool input",
	description: "The project summary tool accepts no arguments.",
});

const ArtworkPreviewInputSchema = z
	.object({
		artworkId: IdSchema.describe("The exact Artwork UID returned by artwork_collection."),
	})
	.strict()
	.meta({
		$id: "urn:serakki:schema:mcp:artwork-preview-input",
		title: "Artwork preview tool input",
		description: "One existing Artwork resource in the currently open project.",
	});

const DeleteResourceInputSchema = z
	.object({
		resourceUid: IdSchema.describe("Exact Artwork, Image, Music or SFX resource UID."),
		revision: NonNegativeIntegerSchema.describe("Current project revision from discovery."),
	})
	.strict()
	.meta({
		$id: "urn:serakki:schema:mcp:delete-resource-input",
		title: "Delete resource input",
		description: "Delete one discovered resource at the exact authoring revision.",
	});

const RefreshProjectInputSchema = z.object({}).strict().meta({
	$id: "urn:serakki:schema:mcp:refresh-project-input",
	title: "Refresh project input",
	description: "Refresh the current Studio project from disk.",
});

const RenameArtworkInputSchema = z
	.object({
		artworkId: IdSchema.describe("The exact Artwork UID returned by artwork_collection."),
		title: ResourceMetadataSchema.shape.title,
		revision: NonNegativeIntegerSchema.describe(
			"The exact project revision returned by project or artwork_collection.",
		),
	})
	.strict()
	.meta({
		$id: "urn:serakki:schema:mcp:rename-artwork-input",
		title: "Rename Artwork tool input",
		description: "An Artwork title change guarded by the current project revision.",
	});

const BoardSnapshotInputSchema = z
	.object({
		space: IdSchema.optional(),
	})
	.strict()
	.meta({
		$id: "urn:serakki:schema:mcp:board-snapshot-input",
		title: "Live Board snapshot input",
		description: "An optional Space; omitted means the current Space.",
	});

const RuntimeSnapshotInputSchema = z
	.object({
		itemId: IdSchema.optional(),
	})
	.strict()
	.meta({
		$id: "urn:serakki:schema:mcp:runtime-snapshot-input",
		title: "Live Runtime snapshot input",
		description: "An optional live item instance ID; omitted means the complete runtime.",
	});

const LineStatusInputSchema = z
	.object({
		ownerItemId: IdSchema.describe(
			"The exact live owner item instance ID from a Board or Runtime snapshot.",
		),
	})
	.strict()
	.meta({
		$id: "urn:serakki:schema:mcp:line-status-input",
		title: "Live item production line status input",
		description:
			"One live Board item instance whose manual lines and queue state should be inspected.",
	});

const ItemReadInputSchema = z
	.object({
		itemUid: IdSchema.describe("The exact item UID returned by item_collection."),
		format: z.enum([
			"text",
			"json",
		]),
	})
	.strict()
	.meta({
		$id: "urn:serakki:schema:mcp:item-read-input",
		title: "Item read tool input",
		description: "Read an Item overview or its complete canonical configuration.",
	});

const ItemLineJsonInputSchema = z
	.object({
		itemUid: IdSchema.describe("The exact item UID returned by item_collection."),
		lineUid: IdSchema.describe(
			"The exact line UID returned by item_lines or item_read (format json).",
		),
	})
	.strict()
	.meta({
		$id: "urn:serakki:schema:mcp:item-line-json-input",
		title: "Item line configuration tool input",
		description: "The item and production-line identities whose canonical config is requested.",
	});

const ItemLinesInputSchema = z
	.object({
		itemUid: IdSchema,
	})
	.strict()
	.meta({
		$id: "urn:serakki:schema:mcp:item-lines-input",
		title: "Item line summaries tool input",
		description: "Read authored line identities and behavior in their existing order.",
	});

interface ItemLineReference {
	readonly itemUid: string;
	readonly lineUid: string;
}

const lineReferenceKeyFn = ({ itemUid, lineUid }: ItemLineReference) =>
	JSON.stringify([
		itemUid,
		lineUid,
	]);

const readAppliedLineUidFn = (operation: editLinesFx.AppliedOperation) =>
	match(operation)
		.with(
			{
				operation: "create",
			},
			({ line }) => line.uid,
		)
		.otherwise(({ lineUid }) => lineUid);

const ItemLinesJsonInputSchema = z
	.object({
		lines: z
			.array(z.object(ItemLineJsonInputSchema.shape).strict())
			.min(1)
			.refine(
				(lines) => new Set(lines.map(lineReferenceKeyFn)).size <= 50,
				"Request at most 50 unique item and line pairs.",
			)
			.describe(
				"Up to 50 unique item and line pairs; duplicates are read once in request order.",
			),
	})
	.strict()
	.meta({
		$id: "urn:serakki:schema:mcp:item-lines-json-input",
		title: "Item line configurations tool input",
		description: "Read canonical line configurations from one project snapshot and revision.",
	});

const ItemsJsonInputSchema = z
	.object({
		itemUids: z
			.array(IdSchema)
			.min(1)
			.refine(
				(itemUids) => new Set(itemUids).size <= 50,
				"Request at most 50 unique item UIDs.",
			)
			.describe(
				"Up to 50 unique item UIDs; duplicate IDs are read only once, in request order.",
			),
	})
	.strict()
	.meta({
		$id: "urn:serakki:schema:mcp:items-json-input",
		title: "Item configurations tool input",
		description: "Read canonical item configurations from one project snapshot and revision.",
	});

const SchemaReadInputSchema = z
	.object({
		format: z.enum([
			"text",
			"json",
		]),
		pointer: z
			.string()
			.optional()
			.describe(
				"RFC 6901 JSON Pointer into the original schema document, selected before $ref expansion; for example /properties/input/items. Omitted or empty selects the whole document. Lookup does not follow $ref. A fragment omits parent constraints.",
			),
		resolveDepth: z
			.number()
			.int()
			.min(0)
			.max(schemaDetailResolveDepthLimit)
			.default(0)
			.describe(
				"Registered $ref expansion depth, 0–2. Zero preserves references; cycles and references at the depth limit remain unresolved.",
			),
		id: z
			.string()
			.min(1)
			.describe(
				"The exact case-sensitive schema ID named by a tool description or a returned $ref.",
			),
	})
	.strict()
	.meta({
		$id: "urn:serakki:schema:mcp:schema-read-input",
		title: "Schema detail tool input",
		description: "The exact registered schema identity to read.",
	});

const errorTextFn = (cause: unknown) => {
	if (cause instanceof GraphQueryError) return `${cause.reason}: ${cause.message}`;
	if (cause instanceof Error) return cause.message;
	return String(cause);
};

const readProjectTextFn = (project: ProjectPayloadSchema.Type, root: string) => {
	const avatarResourceUids = Object.entries(project.config.resources)
		.filter(([role]) => role.startsWith("avatar-"))
		.map(([, resourceUid]) => resourceUid);
	return [
		`Title: ${project.title}`,
		`Project ID: ${project.projectId}`,
		`Source root: ${root}`,
		`Game ID: ${project.config.meta.id}`,
		`Game version: ${formatVersionFn(project.version)}`,
		`Revision: ${project.revision}`,
		`Board: ${project.config.meta.board.width} × ${project.config.meta.board.height}`,
		`Hero artwork: ${project.config.resources.hero}`,
		...(avatarResourceUids.length === 0
			? []
			: [
					`About avatars: ${avatarResourceUids.join(", ")}`,
				]),
		`Items: ${project.config.itemById.size}`,
		`Resources: ${project.resources.length}`,
		`Spaces: ${project.config.spaces?.length ?? 0} (space_collection)`,
		`Atmospheres: ${project.config.atmospheres.length} (atmosphere_collection)`,
	].join("\n");
};

/** Admit exact stored identities before any single-item projection. */
const readItemFx = Effect.fn("readMcpItemFx")(function* (
	project: ProjectPayloadSchema.Type,
	itemUid: string,
) {
	const item = project.config.itemById.get(itemUid);
	if (item === undefined)
		return yield* Effect.fail(new Error(`Item ${itemUid} does not exist in the open project.`));
	return item;
});

const readItemDetailTextFx = Effect.fn("readItemDetailTextFx")(
	(project: ProjectPayloadSchema.Type, itemUid: string) =>
		Effect.gen(function* () {
			const item = yield* readItemFx(project, itemUid);
			return [
				`Item: ${item.title}`,
				`Revision: ${project.revision}`,
				`UID: ${item.uid}`,
				`UI: ${item.ui}`,
				`Board progress: ${item.progress}`,
				`Groups: ${(item.groups ?? []).map((group) => JSON.stringify(group)).join(", ") || "none"}`,
				...(item.description === undefined
					? []
					: [
							"Description:",
							...item.description.split("\n").map((line) => `  ${line}`),
						]),
			].join("\n");
		}),
);

const readItemJsonFx = Effect.fn("readItemJsonFx")(
	(project: ProjectPayloadSchema.Type, itemUid: string) =>
		Effect.gen(function* () {
			const item = yield* readItemFx(project, itemUid);
			return JSON.stringify({
				revision: project.revision,
				item,
			});
		}),
);

const readItemLineJsonFx = Effect.fn("readItemLineJsonFx")(
	(project: ProjectPayloadSchema.Type, itemUid: string, lineUid: string) =>
		Effect.gen(function* () {
			const item = yield* readItemFx(project, itemUid);
			const line = item.lines.find(({ uid }) => uid === lineUid);
			if (line === undefined)
				return yield* Effect.fail(
					new Error(`Line ${lineUid} does not exist on item ${itemUid}.`),
				);
			return JSON.stringify({
				revision: project.revision,
				itemUid,
				line,
			});
		}),
);

const readItemLinesTextFx = Effect.fn("readItemLinesTextFx")(
	(project: ProjectPayloadSchema.Type, itemUid: string) =>
		Effect.gen(function* () {
			const item = yield* readItemFx(project, itemUid);
			return [
				`Project ID: ${project.projectId}`,
				`Revision: ${project.revision}`,
				`Item: ${JSON.stringify(item.title)} [item:${JSON.stringify(item.uid)}]`,
				...(item.lines.length === 0
					? [
							"No authored lines.",
						]
					: [
							`Lines (${item.lines.length}, authored order):`,
							...item.lines.map((line) =>
								[
									`- ${JSON.stringify(line.title)} [line:${JSON.stringify(line.uid)}]`,
									...(line.available === undefined
										? []
										: [
												`  Available Condition: ${JSON.stringify(line.available)}`,
											]),
								].join("\n"),
							),
						]),
			].join("\n");
		}),
);

const readItemLinesJsonFn = (
	project: ProjectPayloadSchema.Type,
	references: ReadonlyArray<ItemLineReference>,
) => {
	const seen = new Set<string>();
	const lines: Array<{
		itemUid: string;
		line: LineSchema.Type;
	}> = [];
	const issues: Array<
		ItemLineReference & {
			reason: "item-not-found" | "line-not-found";
		}
	> = [];
	for (const reference of references) {
		const key = lineReferenceKeyFn(reference);
		if (seen.has(key)) continue;
		seen.add(key);
		const item = project.config.itemById.get(reference.itemUid);
		if (item === undefined) {
			issues.push({
				...reference,
				reason: "item-not-found",
			});
			continue;
		}
		const line = item.lines.find(({ uid }) => uid === reference.lineUid);
		if (line === undefined) {
			issues.push({
				...reference,
				reason: "line-not-found",
			});
			continue;
		}
		lines.push({
			itemUid: reference.itemUid,
			line,
		});
	}
	return JSON.stringify({
		revision: project.revision,
		lines,
		issues,
	});
};

const readItemsJsonFn = (project: ProjectPayloadSchema.Type, itemUids: ReadonlyArray<string>) => {
	const uniqueItemUids = [
		...new Set(itemUids),
	];
	return JSON.stringify({
		revision: project.revision,
		items: uniqueItemUids.flatMap((itemUid) => {
			const item = project.config.itemById.get(itemUid);
			return item === undefined
				? []
				: [
						item,
					];
		}),
		missingItemUids: uniqueItemUids.filter((itemUid) => !project.config.itemById.has(itemUid)),
	});
};

const readCurrentProjectIdFx = (readProjectContextFn: () => string | undefined) =>
	Effect.try({
		try: () => {
			const current = readProjectContextFn();
			if (current === undefined)
				throw new Error(
					"No Studio project is currently open. Open a project in Serakki before using Studio tools.",
				);
			return current;
		},
		catch: (cause) => cause,
	});

const readCurrentProjectFx = (readProjectContextFn: () => string | undefined) =>
	Effect.gen(function* () {
		const projectId = yield* readCurrentProjectIdFx(readProjectContextFn);
		const repository = yield* ProjectRepository;
		const project = yield* repository.readProjectFx(projectId);
		if (project === null)
			return yield* Effect.fail(
				new Error(`The open Studio project ${projectId} no longer exists.`),
			);
		return project;
	});

/** Creates the per-request server acquisition consumed by the MCP HTTP handler. */
export const createServerFx = Effect.fn("createServerFx")(
	({
		notifyProjectChangedFn,
		readProjectContextFn,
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
		readonly readPreviewFx: (
			projectId: string,
			artworkId: string,
		) => Effect.Effect<readArtworkPreviewFx.Result, unknown, never>;
		readonly readAtlasFx: (
			projectId: string,
			artworks: ArtworkAtlasInputSchema.Type["artworks"],
		) => Effect.Effect<readArtworkAtlasFx.Result, unknown, never>;
		readonly storeBoardScreenshotFn: (
			projectId: string,
			dataUrl: string,
		) => {
			readonly token: string;
			readonly bytes: Buffer;
		};
		readonly readPreviewOriginFn: (requestInfo: Request | undefined) => string | undefined;
		readonly repository: OwnedStudioProjectRepository;
		readonly writeDownloadDiagnosticFx?: (body: string) => Effect.Effect<void, unknown, never>;

		readonly runPromiseFn: <Value, Error>(
			effect: Effect.Effect<Value, Error, never>,
			options?: {
				readonly signal: AbortSignal;
			},
		) => Promise<Value>;
	}) =>
		Effect.gen(function* () {
			// SDK callbacks retain this listener's canonical repository and construction host;
			// the outer callback runner still owns cancellation and close settlement.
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
			const graph = yield* createProjectGraphFx();
			const sql = yield* createNodeProjectSqlFx;
			const sqlAdmission = yield* Semaphore.make(1);
			let sqlSource:
				| {
						readonly token: symbol;
						readonly source: ProjectSql.Source;
				  }
				| undefined;
			const readSqlSourceFx = () =>
				sqlAdmission.withPermits(1)(
					Effect.gen(function* () {
						const projectId = yield* readCurrentProjectIdFx(readProjectContextFn);
						const previous =
							sqlSource?.source.projectId === projectId ? sqlSource : undefined;
						const next = yield* repository.readProjectSnapshotFx(
							projectId,
							previous?.token,
						);
						if (next === null)
							return yield* Effect.fail(
								new Error(`The open Studio project ${projectId} no longer exists.`),
							);
						if (next.status === "unchanged") {
							if (previous !== undefined && previous.token === next.token)
								return previous.source;
							return yield* Effect.die(
								"An unchanged SQL source requires its known repository token.",
							);
						}
						sqlSource = {
							token: next.token,
							source: {
								projectId: next.project.projectId,
								revision: next.project.revision,
								config: next.project.config,
							},
						};
						return sqlSource.source;
					}),
				);
			const executeSqlFx = (command: ProjectSql.Command) =>
				readSqlSourceFx().pipe(Effect.flatMap((source) => sql.executeFx(source, command)));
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
								new Error(`The open Studio project ${projectId} no longer exists.`),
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
			// Board readers must reject request failures before projecting text or step data.
			const readSettledBoardResultFx = (result: BoardCommandBatchResultSchema.Type) => {
				if (
					isMatching(
						{
							failure: P._,
						},
						result,
					)
				)
					return Effect.fail(new Error(result.failure.message));
				if (result.status === "failed") return Effect.fail(new Error(result.text));
				return Effect.succeed(result);
			};
			// New schema Effects stay inside the original synchronous registration segments.
			// Restore only at the existing child-owner boundaries; tool execution is independent.
			const createRequestServerFx = Effect.fn("createRequestServerFx")(
				(requestInfo: Request | undefined) =>
					Effect.uninterruptibleMask((restoreFx) =>
						Effect.gen(function* () {
							const requestOrigin = readPreviewOriginFn(requestInfo);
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
									return {
										isError: true,
										content: [
											{
												type: "text" as const,
												text: `Studio operation failed: ${errorTextFn(cause)}`,
											},
										],
									};
								}
							};
							const server = new McpServer(
								{
									name: "serakki-studio",
									version: SerakkiAppVersion,
								},
								{
									maxToolInputElements: McpInputLimits.toolElements,
									instructions:
										"Tools target the open Studio project. For ad hoc configuration analytics start with sql_schema, then sql (text) or sql_json (JSONL text). Before authoring or Board execution, read relevant knowledge (use knowledge_search for discovery). Use discovered IDs and current revision/timestamp guards. Large write tools accept serialized JSON in input.",
								},
							);
							const readProjectFx = () => readCurrentProjectFx(readProjectContextFn);
							const readArtworkProjectIdFx = () =>
								Effect.gen(function* () {
									const projectId =
										yield* readCurrentProjectIdFx(readProjectContextFn);
									// Artwork needs project membership without cloning its detached config.
									const root = yield* repository.readProjectRootFx(projectId);
									if (root === null)
										return yield* Effect.fail(
											new Error(
												`The open Studio project ${projectId} no longer exists.`,
											),
										);
									return projectId;
								});
							server.registerTool(
								"board_command",
								{
									annotations: StudioToolAnnotations.replace,
									description: `Run ordered commands on the ephemeral Board; auto-opens Board with draft Save/Discard/Cancel admission. Manual mode is required for mutations/Tick. Failure stops later steps without rollback; a failed step may have applied effects. Read a snapshot before recovery. structuredContent owns step outcomes and screenshotPublicationErrors; executionStatus unknown and requested cancellation leave settlement unconfirmed. remove_item destroys owned Inventories; cancel_job does not refund material. Screenshots return PNGs/URLs. Result schemas: ${JSON.stringify(yield* resolveSchemaIdFx(BoardCommandStepSchema))}, ${JSON.stringify(yield* resolveSchemaIdFx(BoardCommandRequestFailureSchema))}.`,
									inputSchema:
										yield* createCatalogInputSchemaFx(BoardCommandSchema),
								},
								async (input, context) => {
									let dispatched = false;
									try {
										const { projectId, result } = await runPromiseFn(
											Effect.gen(function* () {
												const project = yield* readProjectFx();
												const commands =
													BoardCommandSchema.parse(input).commands;
												dispatched = true;
												return {
													projectId: project.projectId,
													result: yield* boardCommandFx(
														project.projectId,
														commands,
													),
												};
											}),
											context.mcpReq.signal,
										);
										const content: Array<
											| {
													type: "text";
													text: string;
											  }
											| {
													type: "image";
													data: string;
													mimeType: "image/png";
											  }
										> = [
											{
												type: "text",
												text: result.text,
											},
										];
										const screenshotPublicationErrors: Array<{
											id: string;
											error: string;
										}> = [];
										for (const screenshot of result.screenshots) {
											try {
												const stored = storeBoardScreenshotFn(
													projectId,
													screenshot.dataUrl,
												);
												const url =
													requestOrigin === undefined
														? undefined
														: new URL(
																`/api/board/screenshots/${stored.token}.png`,
																requestOrigin,
															).href;
												content.push({
													type: "text",
													text: `Screenshot for command ID ${JSON.stringify(screenshot.id)} (image/png, ${stored.bytes.byteLength} bytes).${url === undefined ? "" : ` Download: ${url}`}`,
												});
												content.push({
													type: "image",
													data: stored.bytes.toString("base64"),
													mimeType: "image/png",
												});
											} catch (cause) {
												screenshotPublicationErrors.push({
													id: screenshot.id,
													error: errorTextFn(cause),
												});
												content.push({
													type: "text",
													text: `Screenshot for command ID ${JSON.stringify(screenshot.id)} could not be published: ${errorTextFn(cause)}. Earlier successful commands remain committed.`,
												});
											}
										}
										const status =
											result.status === "failed" ||
											screenshotPublicationErrors.length > 0
												? "failed"
												: "success";
										const failure = isMatching(
											{
												failure: P._,
											},
											result,
										)
											? result.failure
											: undefined;
										const executionStatus =
											failure?.executionStatus ?? result.status;
										content[0] = {
											type: "text",
											text: `Result status: ${status}\n\nBoard execution status: ${executionStatus}\n\n${result.text}`,
										};
										return {
											content,
											isError: status === "failed",
											structuredContent: {
												status,
												executionStatus,
												...(failure === undefined
													? {}
													: {
															failure,
														}),
												steps: result.steps,
												screenshotPublicationErrors,
											},
										};
									} catch (cause) {
										if (context.mcpReq.signal.aborted) throw cause;
										const failure = {
											code: dispatched ? "transport" : "admission",
											executionStatus: dispatched ? "unknown" : "not_started",
											cancellation: "not_requested",
											message: errorTextFn(cause),
										} satisfies BoardCommandRequestFailureSchema.Type;
										return {
											isError: true,
											structuredContent: {
												status: "failed",
												executionStatus: failure.executionStatus,
												steps: [],
												screenshotPublicationErrors: [],
												failure,
											},
											content: [
												{
													type: "text" as const,
													text: `Result status: failed\n\nBoard execution status: ${failure.executionStatus}\n\nStudio operation failed: ${failure.message}`,
												},
											],
										};
									}
								},
							);
							server.registerTool(
								"board_snapshot",
								{
									annotations: StudioToolAnnotations.readOnly,
									description:
										"Read a zero-based ASCII Board grid and exact live-instance legend for the current or requested Space, without advancing time. Distinguishes not-yet-created and unknown Spaces.",
									inputSchema:
										yield* createCatalogInputSchemaFx(BoardSnapshotInputSchema),
								},
								async (input, context) =>
									runToolFn(
										readProjectFx().pipe(
											Effect.flatMap((project) =>
												boardCommandFx(project.projectId, [
													{
														id: "board-snapshot",
														type: "board",
														data: {
															space: input.space,
														},
													},
												]).pipe(
													Effect.flatMap(readSettledBoardResultFx),
													Effect.map((result) => result.text),
												),
											),
										),
										context.mcpReq.signal,
									),
							);
							server.registerTool(
								"runtime_snapshot",
								{
									annotations: StudioToolAnnotations.readOnly,
									description:
										"Read complete canonical Board runtime, or the ownership closure of one live itemId, without advancing time. Output is untruncated and can be enormous; prefer runtime_instances_json for compact identities.",
									inputSchema: yield* createCatalogInputSchemaFx(
										RuntimeSnapshotInputSchema,
									),
								},
								async (input, context) =>
									runToolFn(
										readProjectFx().pipe(
											Effect.flatMap((project) =>
												boardCommandFx(project.projectId, [
													{
														id: "runtime-snapshot",
														type: "runtime",
														data: {
															itemId: input.itemId,
														},
													},
												]).pipe(
													Effect.flatMap(readSettledBoardResultFx),
													Effect.flatMap((result) => {
														const step = result.steps[0];
														if (
															!isMatching(
																{
																	status: "success",
																	type: "runtime",
																},
																step,
															)
														)
															return Effect.fail(
																new Error(
																	step !== undefined &&
																		step.status !== "success"
																		? step.error
																		: "Runtime snapshot did not settle.",
																),
															);
														const heading =
															input.itemId === undefined
																? "Complete runtime snapshot (all canonical fields):"
																: `Runtime details for live item instance ${JSON.stringify(input.itemId)}:`;
														return Effect.succeed(
															`${heading}\n${JSON.stringify(step.result)}`,
														);
													}),
												),
											),
										),
										context.mcpReq.signal,
									),
							);
							server.registerTool(
								"runtime_instances_json",
								{
									annotations: StudioToolAnnotations.readOnly,
									description:
										"Read compact live Board identities/state as {instances,missingItemIds}, without advancing time or hydrating definitions. Optional itemIds/itemUid/space filters intersect; filtered-out existing IDs are not missing. Board opens automatically. Use an instances batch step between mutations; see knowledge topic board for locations/termination.",
									// A tool-root resource ID must not change fragment scope inside the batch schema.
									inputSchema: yield* createCatalogInputSchemaFx(
										z.object(RuntimeInstancesInputSchema.shape).strict().meta({
											$id: "urn:serakki:schema:mcp:runtime-instances-json-input",
											title: "Compact live Runtime instance input",
											description:
												"Intersect optional exact live identities, Item UID and current Board Space filters.",
										}),
									),
								},
								async (input, context) =>
									runToolFn(
										readProjectFx().pipe(
											Effect.flatMap((project) =>
												boardCommandFx(project.projectId, [
													{
														id: "runtime-instances",
														type: "instances",
														data: input,
													},
												]).pipe(
													Effect.flatMap(readSettledBoardResultFx),
													Effect.flatMap((result) => {
														const step = result.steps[0];
														if (
															!isMatching(
																{
																	status: "success",
																	type: "instances",
																},
																step,
															)
														)
															return Effect.fail(
																new Error(
																	step !== undefined &&
																		step.status !== "success"
																		? step.error
																		: "Runtime instances did not settle.",
																),
															);
														return Effect.succeed(
															JSON.stringify(step.result),
														);
													}),
												),
											),
										),
										context.mcpReq.signal,
									),
							);
							server.registerTool(
								"line_status",
								{
									annotations: StudioToolAnnotations.readOnly,
									description: `Read one live owner without advancing time. structuredContent separates manual Line enqueue/start blockers, queue capacity and all active Jobs with remainingMs, continuation status and blockers. No Item definitions; zero remaining time is not completion. Result schema ${JSON.stringify(yield* resolveSchemaIdFx(BoardLineStatusSchema))}; knowledge topic board.`,
									inputSchema:
										yield* createCatalogInputSchemaFx(LineStatusInputSchema),
								},
								async (input, context) =>
									runToolFn(
										readProjectFx().pipe(
											Effect.flatMap((project) =>
												boardCommandFx(project.projectId, [
													{
														id: "line-status",
														type: "line_status",
														data: {
															ownerItemId: input.ownerItemId,
														},
													},
												]).pipe(
													Effect.flatMap(readSettledBoardResultFx),
													Effect.flatMap((result) => {
														const step = result.steps.find(
															(step) => step.id === "line-status",
														);
														if (
															!isMatching(
																{
																	status: "success",
																	type: "line_status",
																},
																step,
															)
														)
															return Effect.fail(
																new Error(
																	"Line status did not settle.",
																),
															);
														return Effect.succeed({
															content: [
																{
																	type: "text" as const,
																	text: result.text,
																},
															],
															structuredContent: step.result,
														});
													}),
												),
											),
										),
										context.mcpReq.signal,
									),
							);
							server.registerTool(
								"knowledge",
								{
									annotations: StudioToolAnnotations.readOnly,
									description:
										"Read the overview, authoring/gameplay topic indexes, a complete focused subtopic (e.g. authoring-spaces), patterns, board, or exact excerpts [{topic,startLine,endLine}]. Indexes and knowledge_search return topic read calls. Excerpt bounds are 1-based inclusive; choose topic or excerpts. Up to 12 ranges and 32 KiB; invalid reads fail without partial output. No open project needed.",
									inputSchema:
										yield* createCatalogInputSchemaFx(KnowledgeInputSchema),
								},
								async (input) => runToolFn(knowledge.readFx(input)),
							);
							server.registerTool(
								"knowledge_search",
								{
									annotations: StudioToolAnnotations.readOnly,
									description:
										"Find handbook sections with 1–6 independent English queries. Ranks shared terms in headings, Hint terms and content without requiring every word; fuzzy fallback handles queries with no lexical matches. Returns direct topic read calls, heading paths, exact line bounds and previews. Up to 12 results/8 KiB, with omissions reported. No open project needed.",
									inputSchema: yield* createCatalogInputSchemaFx(
										KnowledgeSearchInputSchema,
									),
								},
								async (input) => runToolFn(knowledge.searchFx(input)),
							);
							server.registerTool(
								"schema",
								{
									annotations: StudioToolAnnotations.readOnly,
									description:
										"Read a registered schema by exact id as text fields/constraints or exact compact JSON. Required format: text or json. Optional RFC 6901 pointer selects before resolveDepth 0–2 expansion; fragments omit parent constraints and text required/optional labels are local. Remaining refs retain identity. Invalid paths or source/output above 64 KiB fail; narrow pointer/depth. No open project needed.",
									inputSchema:
										yield* createCatalogInputSchemaFx(SchemaReadInputSchema),
								},
								async ({ id, resolveDepth, pointer, format }) =>
									runToolFn(
										readSchemaDetailTextFx(
											schemas,
											id,
											resolveDepth,
											pointer,
											format,
										),
									),
							);

							{
								const schemaId = yield* resolveSchemaIdFx(CreateItemInputSchema);
								server.registerTool(
									"create_item",
									{
										annotations: StudioToolAnnotations.create,
										description: `Create a saved Item with generated Item UID and Studio defaults. Supplied Line definitions retain their explicit UIDs for local Production and timer references; duplicate identities, multiple Default Productions or invalid references reject. Input schema: ${JSON.stringify(schemaId)}.`,
										inputSchema:
											yield* createCatalogInputSchemaFx(JsonToolInputSchema),
									},
									async ({ input }) =>
										runToolFn(
											parseToolInputJsonFx(input, CreateItemInputSchema).pipe(
												Effect.flatMap((decodedInput) =>
													readProjectFx().pipe(
														Effect.flatMap((project) =>
															createItemFx({
																input: decodedInput,
																notifyProjectChangedFn,
																project,
															}),
														),
													),
												),
											),
										),
								);
							}
							{
								const schemaId = yield* resolveSchemaIdFx(EditItemInputSchema);
								server.registerTool(
									"edit_item",
									{
										annotations: StudioToolAnnotations.replace,
										description: `Replace supplied top-level Item values; omitted fields stay, null clears optional fields. Read JSON before replacing nested values. Prefer edit_items for multiple Items. Input schema: ${JSON.stringify(schemaId)}.`,
										inputSchema:
											yield* createCatalogInputSchemaFx(JsonToolInputSchema),
									},
									async ({ input }) =>
										runToolFn(
											parseToolInputJsonFx(input, EditItemInputSchema).pipe(
												Effect.flatMap((decodedInput) =>
													readProjectFx().pipe(
														Effect.flatMap((project) =>
															editItemFx({
																input: decodedInput,
																notifyProjectChangedFn,
																project,
															}),
														),
													),
												),
											),
										),
								);
							}
							server.registerTool(
								"edit_items",
								{
									annotations: StudioToolAnnotations.guardedReplace,
									description: `Patch 1–20 distinct Items with one revision, commit and Board reset. Invalid/stale input writes nothing; filesystem commit is best-effort. Input schema: ${JSON.stringify(yield* resolveSchemaIdFx(EditItemsInputSchema))}.`,
									inputSchema:
										yield* createCatalogInputSchemaFx(JsonToolInputSchema),
								},
								async ({ input }) =>
									runToolFn(
										Effect.gen(function* () {
											const decoded = yield* parseToolInputJsonFx(
												input,
												EditItemsInputSchema,
											);
											const project = yield* readProjectFx();
											const commit = yield* patchItemsFx({
												...decoded,
												project,
											});
											yield* notifyProjectChangedFx(
												notifyProjectChangedFn,
												project.projectId,
											);
											return createItemMutationResultFn({
												revision: commit.revision,
												itemUids: decoded.items.map(
													({ itemUid }) => itemUid,
												),
												text: [
													`Edited ${decoded.items.length} items.`,
													`Revision: ${commit.revision}`,
													...decoded.items.map(
														({ itemUid, patch }, index) =>
															`${index + 1}. ${itemUid}: ${Object.keys(patch).sort().join(", ")}`,
													),
												].join("\n"),
											});
										}),
									),
							);

							const lineTools = [
								{
									name: "create_item_line",
									annotations: StudioToolAnnotations.guardedCreate,
									schema: CreateItemLineInputSchema,
									description:
										"Append a complete standalone Line from the current project revision. Omit uid; a fresh UID is generated. Production bindings and Defaults stay unchanged; use edit_item_sections for focused consumer changes.",
									decodeFx: (input: string) =>
										parseToolInputJsonFx(input, CreateItemLineInputSchema).pipe(
											Effect.map((decoded) => ({
												...decoded,
												operation: "create" as const,
											})),
										),
								},
								{
									name: "replace_item_line",
									annotations: StudioToolAnnotations.guardedReplace,
									schema: ReplaceItemLineInputSchema,
									description:
										"Replace one complete standalone Line using item_line_json revision. Omit config uid; target UID/position stay. Omitted optional values are removed. Production bindings and Defaults stay unchanged; use edit_item_sections for focused consumer changes.",
									decodeFx: (input: string) =>
										parseToolInputJsonFx(
											input,
											ReplaceItemLineInputSchema,
										).pipe(
											Effect.map((decoded) => ({
												...decoded,
												operation: "replace" as const,
											})),
										),
								},
								{
									name: "delete_item_line",
									annotations: StudioToolAnnotations.guardedReplace,
									schema: DeleteItemLineInputSchema,
									description:
										"Delete one exact Line using item_line_json revision; a missing UID rejects. Other values/order stay.",
									decodeFx: (input: string) =>
										parseToolInputJsonFx(input, DeleteItemLineInputSchema).pipe(
											Effect.map((decoded) => ({
												...decoded,
												operation: "delete" as const,
											})),
										),
								},
							];
							for (const {
								name,
								schema,
								description,
								annotations,
								decodeFx,
							} of lineTools) {
								server.registerTool(
									name,
									{
										annotations,
										description: `${description} Input schema ${JSON.stringify(yield* resolveSchemaIdFx(schema))}.`,
										inputSchema:
											yield* createCatalogInputSchemaFx(JsonToolInputSchema),
									},
									async ({ input }) => {
										const commandFx: Effect.Effect<
											mutateItemLineFx.Command,
											unknown
										> = decodeFx(input);
										return runToolFn(
											commandFx.pipe(
												Effect.flatMap((command) =>
													readProjectFx().pipe(
														Effect.flatMap((project) =>
															mutateItemLineFx({
																input: command,
																notifyProjectChangedFn,
																project,
															}),
														),
													),
												),
											),
										);
									},
								);
							}

							server.registerTool(
								"edit_item_lines",
								{
									annotations: StudioToolAnnotations.guardedReplace,
									description: `Apply 1–20 complete standalone Line edits with one revision, commit and Board reset. Omit config uid. Production bindings and Defaults stay unchanged; use edit_item_sections for focused consumer changes. Invalid/stale input writes nothing; file commit is best-effort. Input schema ${JSON.stringify(yield* resolveSchemaIdFx(EditItemLinesInputSchema))}.`,
									inputSchema:
										yield* createCatalogInputSchemaFx(JsonToolInputSchema),
								},
								async ({ input }) =>
									runToolFn(
										Effect.gen(function* () {
											const decoded = yield* parseToolInputJsonFx(
												input,
												EditItemLinesInputSchema,
											);
											const project = yield* readProjectFx();
											const { commit, operations } = yield* editLinesFx({
												...decoded,
												project,
											});
											yield* notifyProjectChangedFx(
												notifyProjectChangedFn,
												project.projectId,
											);
											return createItemMutationResultFn({
												revision: commit.revision,
												itemUids: operations.map(({ itemUid }) => itemUid),
												lineUids: operations.map(readAppliedLineUidFn),
												text: [
													`Edited ${decoded.operations.length} item lines.`,
													`Revision: ${commit.revision}`,
													...operations.map(
														(operation, index) =>
															`${index + 1}. ${operation.operation}: ${operation.itemUid} / ${readAppliedLineUidFn(operation)}`,
													),
												].join("\n"),
											});
										}),
									),
							);

							server.registerTool(
								"item_line_order",
								{
									annotations: StudioToolAnnotations.guardedReplace,
									description:
										"Reorder existing Lines using every line UID exactly once and the current project revision from item_lines or another saved-config read. Missing/unknown/duplicate IDs reject without a write. Changes only order.",
									inputSchema:
										yield* createCatalogInputSchemaFx(ItemLineOrderInputSchema),
								},
								async (input) =>
									runToolFn(
										Effect.gen(function* () {
											const project = yield* readProjectFx();
											const { commit } = yield* orderLinesFx({
												...input,
												project,
											});
											yield* notifyProjectChangedFx(
												notifyProjectChangedFn,
												project.projectId,
											);
											return createItemMutationResultFn({
												revision: commit.revision,
												itemUids: [
													input.itemUid,
												],
												lineUids: input.lineUids,
												text: [
													"Reordered item lines.",
													`Item UID: ${input.itemUid}`,
													`Line UIDs: ${input.lineUids.join(", ")}`,
													`Revision: ${commit.revision}`,
												].join("\n"),
											});
										}),
									),
							);

							yield* restoreFx(
								registerGameplayDesignToolsFx({
									notifyProjectChangedFn,
									readProjectFx,
									repository,
									runToolFn,
									server,
								}),
							);
							yield* restoreFx(
								registerTranslationToolsFx({
									notifyProjectChangedFn,
									readProjectFx,
									repository,
									runToolFn,
									server,
								}),
							);
							yield* restoreFx(
								registerSpaceToolsFx({
									notifyProjectChangedFn,
									readProjectFx,
									repository,
									runToolFn,
									server,
								}),
							);
							yield* restoreFx(
								registerAtmosphereToolsFx({
									notifyProjectChangedFn,
									readProjectFx,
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
										"Read the open project identity, canonical local source root, revision, version, Board dimensions and collection sizes from one accepted native snapshot. The root identifies the authoring directory, independently of the application/worktree running Studio. Does not switch projects.",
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
														`The open Studio project ${projectId} no longer exists.`,
													),
												);
											return readProjectTextFn(
												snapshot.project,
												snapshot.root,
											);
										}),
									),
							);
							server.registerTool(
								"refresh_project",
								{
									annotations: StudioToolAnnotations.replace,
									description:
										"Reload external file edits through Studio Refresh: discards unsaved drafts and resets Board even at unchanged revision. Preserve meta.id; finish external writes first. Navigation/replacement, unavailable renderer or invalid source reject. Reread identities/revision afterward.",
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
											return [
												"Refreshed project from disk.",
												`Project ID: ${result.projectId}`,
												`Revision: ${result.revision}`,
												`Items: ${result.itemCount}`,
												`Resources: ${result.resourceCount}`,
												"Unsaved drafts discarded; Board runtime reset. Read fresh identities and revision before continuing.",
											].join("\n");
										}),
										context.mcpReq.signal,
									),
							);
							server.registerTool(
								"delete_resource",
								{
									annotations: StudioToolAnnotations.guardedReplace,
									description:
										"Delete an exact resource and sidecar. Artwork/Image usages block deletion; Music/SFX assignments and Note links are cleaned automatically. Requires current revision.",
									inputSchema:
										yield* createCatalogInputSchemaFx(
											DeleteResourceInputSchema,
										),
								},
								async ({ resourceUid, revision }) =>
									runToolFn(
										Effect.gen(function* () {
											const project = yield* readProjectFx();
											const resource = project.resources.find(
												({ uid }) => uid === resourceUid,
											);
											if (resource === undefined)
												return yield* Effect.fail(
													new ProjectRepositoryError({
														operation: "delete-resource",
														message: `Resource ${resourceUid} does not exist in the open project.`,
													}),
												);
											const saved = yield* repository.deleteResourceFx({
												projectId: project.projectId,
												expectedRevision: revision,
												resourceUid,
											});
											yield* notifyProjectChangedFx(
												notifyProjectChangedFn,
												project.projectId,
											);
											return [
												"Deleted resource.",
												`Resource UID: ${resourceUid}`,
												`Type: ${resource.type}`,
												`Revision: ${saved.revision}`,
											].join("\n");
										}),
									),
							);
							server.registerTool(
								"item_collection",
								{
									annotations: StudioToolAnnotations.readOnly,
									description:
										"Discover paged Item identities/titles/descriptions with the Studio's fuzzy search.",
									inputSchema:
										yield* createCatalogInputSchemaFx(
											ItemCollectionInputSchema,
										),
								},
								async (input) =>
									runToolFn(
										readProjectFx().pipe(
											Effect.map((project) =>
												readItemCollectionTextFn(project, input),
											),
										),
									),
							);
							server.registerTool(
								"artwork_collection",
								{
									annotations: StudioToolAnnotations.readOnly,
									description:
										"Discover paged Artwork identities/types using Studio usage and fuzzy-search filters.",
									inputSchema: yield* createCatalogInputSchemaFx(
										ArtworkCollectionInputSchema,
									),
								},
								async (input) =>
									runToolFn(
										readProjectFx().pipe(
											Effect.map((project) =>
												readArtworkCollectionTextFn(project, input),
											),
										),
									),
							);
							server.registerTool(
								"rename_artwork",
								{
									annotations: StudioToolAnnotations.guardedReplace,
									description:
										"Rename Artwork metadata at current revision; preserves UID/image/references. Empty title, missing or non-Artwork ID reject.",
									inputSchema:
										yield* createCatalogInputSchemaFx(RenameArtworkInputSchema),
								},
								async ({ artworkId, title, revision }) =>
									runToolFn(
										Effect.gen(function* () {
											const project = yield* readProjectFx();
											const artwork = project.resources.find(
												({ uid }) => uid === artworkId,
											);
											if (artwork?.type !== "artwork")
												return yield* Effect.fail(
													new Error(
														`Artwork ${artworkId} does not exist in the open project.`,
													),
												);
											const saved = yield* repository.saveResourceMetadataFx({
												projectId: project.projectId,
												resourceUid: artworkId,
												title,
												expectedRevision: revision,
											});
											yield* notifyProjectChangedFx(
												notifyProjectChangedFn,
												project.projectId,
											);
											return [
												"Renamed Artwork.",
												`Artwork UID: ${artworkId}`,
												`Title: ${JSON.stringify(title)}`,
												`Revision: ${saved.revision}`,
											].join("\n");
										}),
									),
							);
							server.registerTool(
								"artwork_import",
								{
									annotations: {
										...StudioToolAnnotations.create,
										openWorldHint: true,
									},
									description:
										"Import a ChatGPT-provided square image as new Artwork using its top-level file object and current project revision. Downloads the temporary HTTPS URL; Studio import creates a fresh UID and converts to lossless AVIF. Does not assign it to an Item.",
									inputSchema:
										yield* createCatalogInputSchemaFx(ArtworkImportInputSchema),
									_meta: {
										"openai/fileParams": [
											"file",
										],
									},
								},
								async (input) =>
									runToolFn(
										Effect.gen(function* () {
											const project = yield* readProjectFx();
											const imported = yield* importStudioRemoteArtworkFx({
												input,
												downloadBytesFx: (url) =>
													downloadStudioArtworkFileFx(
														url,
														writeDownloadDiagnosticFx,
													),
												isProjectCurrentFn: () =>
													readProjectContextFn() === project.projectId,
												projectId: project.projectId,
												repository,
											});
											yield* notifyProjectChangedFx(
												notifyProjectChangedFn,
												project.projectId,
											);
											return `Imported Artwork ${JSON.stringify(imported.resource.title)}. Artwork UID: ${imported.resource.uid}. Project revision: ${imported.project.revision}. Source file ID: ${input.file.file_id}.`;
										}),
									),
							);
							server.registerTool(
								"artwork_preview",
								{
									annotations: StudioToolAnnotations.readOnly,
									description:
										"View Artwork as PNG (max 512 × 512) and a public URL for the current project/listener. Discover IDs with artwork_collection.",
									inputSchema:
										yield* createCatalogInputSchemaFx(
											ArtworkPreviewInputSchema,
										),
								},
								async ({ artworkId }) => {
									try {
										const preview = await runPromiseFn(
											Effect.gen(function* () {
												const projectId = yield* readArtworkProjectIdFx();
												return yield* readPreviewFx(projectId, artworkId);
											}),
										);
										const url =
											requestOrigin === undefined
												? undefined
												: new URL(
														`/api/artworks/${encodeURIComponent(artworkId)}/preview`,
														requestOrigin,
													).href;
										return {
											content: [
												{
													type: "text" as const,
													text: `Artwork ${artworkId} (image/png, ${preview.bytes.byteLength} bytes).${url === undefined ? "" : ` Download: ${url}`}`,
												},
												{
													type: "image" as const,
													data: preview.bytes.toString("base64"),
													mimeType: "image/png",
												},
											],
										};
									} catch (cause) {
										return {
											isError: true,
											content: [
												{
													type: "text" as const,
													text: `Studio operation failed: ${errorTextFn(cause)}`,
												},
											],
										};
									}
								},
							);
							server.registerTool(
								"artwork_atlas",
								{
									annotations: StudioToolAnnotations.readOnly,
									description:
										"View 1–9 Artwork images in input order as a PNG grid and public URL. showArtworkId burns the ID into its cell.",
									inputSchema:
										yield* createCatalogInputSchemaFx(ArtworkAtlasInputSchema),
								},
								async ({ artworks }) => {
									try {
										const atlas = await runPromiseFn(
											Effect.gen(function* () {
												const projectId = yield* readArtworkProjectIdFx();
												return yield* readAtlasFx(projectId, artworks);
											}),
										);
										const url =
											requestOrigin === undefined
												? undefined
												: new URL("/api/artworks/atlas", requestOrigin);
										url?.searchParams.set("artworks", JSON.stringify(artworks));
										return {
											content: [
												{
													type: "text" as const,
													text: `Artwork atlas (${atlas.columns} x ${atlas.rows}, image/png, ${atlas.bytes.byteLength} bytes). Cells in row-major order:\n${artworks.map((artwork, index) => `${index + 1}. ${artwork.artworkId}${artwork.showArtworkId ? " (ID shown)" : ""}`).join("\n")}${url === undefined ? "" : `\nDownload: ${url.href}`}`,
												},
												{
													type: "image" as const,
													data: atlas.bytes.toString("base64"),
													mimeType: "image/png",
												},
											],
										};
									} catch (cause) {
										return {
											isError: true,
											content: [
												{
													type: "text" as const,
													text: `Studio operation failed: ${errorTextFn(cause)}`,
												},
											],
										};
									}
								},
							);
							yield* restoreFx(
								registerNoteToolsFx({
									notifyProjectChangedFn,
									readProjectFx,
									repository,
									runToolFn,
									server,
								}),
							);
							yield* restoreFx(
								registerItemSectionToolsFx({
									server,
									readProjectFx,
									repository,
									runToolFn,
									notifyProjectChangedFn,
								}),
							);
							server.registerTool(
								"item_read",
								{
									annotations: StudioToolAnnotations.readOnly,
									description:
										"Read one Item and revision: text overview or complete JSON configuration for broad operations. For a small edit, start with item_section_read for one section/definition or item_line_json for one Line.",
									inputSchema:
										yield* createCatalogInputSchemaFx(ItemReadInputSchema),
								},
								async ({ itemUid, format }) =>
									runToolFn(
										readProjectFx().pipe(
											Effect.flatMap((project) =>
												format === "json"
													? readItemJsonFx(project, itemUid)
													: readItemDetailTextFx(project, itemUid),
											),
										),
									),
							);
							server.registerTool(
								"items_json",
								{
									description:
										"Read selected complete Items from one revision: {revision,items,missingItemUids}. Deduplicates IDs in first-request order; use returned revision for writes.",
									inputSchema:
										yield* createCatalogInputSchemaFx(ItemsJsonInputSchema),
									annotations: StudioToolAnnotations.readOnly,
								},
								async ({ itemUids }) =>
									runToolFn(
										readProjectFx().pipe(
											Effect.map((project) =>
												readItemsJsonFn(project, itemUids),
											),
										),
									),
							);
							server.registerTool(
								"item_lines",
								{
									description:
										"Read compact authored Line identities/behavior in stored order with project revision. Values are authored, not evaluated runtime availability. Use item_lines_json for complete configs.",
									inputSchema:
										yield* createCatalogInputSchemaFx(ItemLinesInputSchema),
									annotations: StudioToolAnnotations.readOnly,
								},
								async ({ itemUid }) =>
									runToolFn(
										readProjectFx().pipe(
											Effect.flatMap((project) =>
												readItemLinesTextFx(project, itemUid),
											),
										),
									),
							);
							server.registerTool(
								"item_lines_json",
								{
									description:
										"Read selected complete Lines from one revision: {revision,lines,issues}. Deduplicates Item/Line pairs in first-request order; issues distinguish missing Item/Line. Use returned revision for writes.",
									inputSchema:
										yield* createCatalogInputSchemaFx(ItemLinesJsonInputSchema),
									annotations: StudioToolAnnotations.readOnly,
								},
								async ({ lines }) =>
									runToolFn(
										readProjectFx().pipe(
											Effect.map((project) =>
												readItemLinesJsonFn(project, lines),
											),
										),
									),
							);
							server.registerTool(
								"item_line_json",
								{
									annotations: StudioToolAnnotations.readOnly,
									description:
										"Read one complete saved Line and project revision before replacement. Preserve unchanged authoring values and omit immutable uid from the replacement config.",
									inputSchema:
										yield* createCatalogInputSchemaFx(ItemLineJsonInputSchema),
								},
								async ({ itemUid, lineUid }) =>
									runToolFn(
										readProjectFx().pipe(
											Effect.flatMap((project) =>
												readItemLineJsonFx(project, itemUid, lineUid),
											),
										),
									),
							);
							yield* restoreFx(
								registerGraphToolsFx({
									server,
									readGraphFx,
									runToolFn,
								}),
							);
							yield* restoreFx(
								registerSqlToolsFx({
									server,
									executeSqlFx,
									runToolFn,
								}),
							);
							return server;
						}),
					),
			);
			// The SDK's Promise factory shares the listener-owned runtime with tool callbacks.
			return {
				closeSqlFx: sql.closeFx,
				closeSqlSyncFn: sql.closeSyncFn,
				create: ({ requestInfo }: { readonly requestInfo?: Request }) =>
					runPromiseFn(createRequestServerFx(requestInfo), requestInfo?.signal),
			} as const;
		}),
);
