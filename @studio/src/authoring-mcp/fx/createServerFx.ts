import { RuntimeIdSchema } from "~/runtime-identity/schema/RuntimeIdSchema";
import { EngineImage } from "~/engine-worker/service/EngineImage";
import { OpaqueIdSchema } from "~/game-value/schema/OpaqueIdSchema";
import { ProjectDataResourcesSchema } from "~studio/project-authoring/schema/ProjectDataResourcesSchema";
import { formatBoardCommandResponseFn } from "~studio/authoring-mcp/fn/formatBoardCommandResponseFn";
import { RuntimeInspectionInputSchema } from "~studio/studio-board/schema/RuntimeInspectionInputSchema";
import { formatRuntimeInspectionFn } from "~studio/studio-board/fn/formatRuntimeInspectionFn";
import { readAuthoringTextResultFn } from "~studio/authoring-mcp/fn/readAuthoringTextResultFn";
import { readArtworkDownloadPinFn } from "~studio/authoring-mcp/fn/readArtworkDownloadPinFn";
import { readStaleProjectReadResultFn } from "~studio/authoring-mcp/fn/readStaleProjectReadResultFn";
import { ProjectDetailTokenSchema } from "~studio/authoring-mcp/schema/ProjectDetailTokenSchema";
import { formatDiagnosticPathFn } from "~studio/game-config-diagnostic/fn/formatDiagnosticPathFn";
import { formatMcpToolCallFn } from "~studio/authoring-mcp/fn/formatMcpToolCallFn";
import { McpReadSuggestionError } from "~studio/authoring-mcp/error/McpReadSuggestionError";
import { isMatching, match, P } from "ts-pattern";
import { schemaDetailResolveDepthLimit } from "~studio/authoring-mcp/constant/schemaDetailResolveDepthLimit";
import type { ProjectPayloadSchema } from "~studio/project-authoring/schema/ProjectPayloadSchema";
import type { StudioMcpProjectExecution } from "~studio/authoring-mcp/type/StudioMcpProjectExecution";
import type { StudioMcpRunPromiseFn } from "~studio/authoring-mcp/type/StudioMcpRunPromiseFn";
import { createCatalogInputSchemaFx } from "~studio/authoring-mcp/fx/createCatalogInputSchemaFx";
import { BoardCommandRequestFailureSchema } from "~studio/studio-command/schema/BoardCommandRequestFailureSchema";
import { BoardCommandStepSchema } from "~studio/studio-command/schema/BoardCommandStepSchema";
import { BoardLineStatusSchema } from "~/engine-worker/schema/BoardLineStatusSchema";
import { RuntimeInstancesInputSchema } from "~/engine-worker/schema/RuntimeInstancesInputSchema";
import { ProjectRepository } from "~studio/project-authoring/service/ProjectRepository";
import { ProjectRepositoryError } from "~studio/project-authoring/error/ProjectRepositoryError";
import { StudioToolAnnotations } from "~studio/authoring-mcp/constant/StudioToolAnnotations";
import { registerGraphToolsFx } from "~studio/authoring-mcp/fx/registerGraphToolsFx";
import { registerSqlToolsFx } from "~studio/authoring-mcp/fx/registerSqlToolsFx";
import { createNodeProjectSqlFx } from "~studio/project-sql/fx/createNodeProjectSqlFx";
import type { ProjectSql } from "~studio/project-sql/type/ProjectSql";
import { formatVersionFn } from "~studio/game-version/fn/formatVersionFn";
import { createItemMutationResultFn } from "~studio/authoring-mcp/fn/createItemMutationResultFn";
// Register the output-only receipt for schema discovery; no tool input imports it.
import "~studio/authoring-mcp/schema/ItemMutationReceiptSchema";
import { McpServer, type CallToolResult } from "@modelcontextprotocol/server";
import { Context, Effect, Order, Result, Semaphore } from "effect";
import { z } from "zod";
import { KnowledgeInputSchema } from "~studio/authoring-mcp/schema/KnowledgeInputSchema";
import { KnowledgeSearchInputSchema } from "~studio/authoring-mcp/schema/KnowledgeSearchInputSchema";
import { createKnowledgeFx } from "~studio/authoring-mcp/fx/createKnowledgeFx";

import { SerakkiAppVersion } from "~/application-version/constant/SerakkiAppVersion";

import type { OwnedStudioProjectRepository } from "~studio/project-authoring/type/OwnedStudioProjectRepository";
import { IdSchema } from "~/game-value/schema/IdSchema";
import { ResourceMetadataSchema } from "~/game-config-resource/schema/ResourceMetadataSchema";
import { ArtworkCollectionInputSchema } from "~studio/authoring-mcp/schema/ArtworkCollectionInputSchema";
import type { readArtworkPreviewFx } from "~studio/authoring-mcp/fx/readArtworkPreviewFx";
import type { readArtworkAtlasFx } from "~studio/authoring-mcp/fx/readArtworkAtlasFx";
import { ArtworkAtlasInputSchema } from "~studio/authoring-mcp/schema/ArtworkAtlasInputSchema";
import { ArtworkImportInputSchema } from "~studio/authoring-mcp/schema/ArtworkImportInputSchema";
import { importStudioRemoteArtworkFx } from "~studio/resource-authoring/fx/importStudioRemoteArtworkFx";
import { downloadStudioArtworkFileFx } from "~studio/resource-authoring/fx/downloadStudioArtworkFileFx";
import { createProjectGraphFx } from "~studio/graph/fx/createProjectGraphFx";
import { GraphQueryError } from "~studio/graph/error/GraphQueryError";
import type { ProjectGraphSnapshot } from "~studio/graph/type/ProjectGraphSnapshot";
import { BoardCommandInputSchema } from "~studio/authoring-mcp/schema/BoardCommandInputSchema";
import type { BoardCommandBatchResultSchema } from "~studio/studio-command/schema/BoardCommandBatchResultSchema";
import { CreateItemInputSchema } from "~studio/authoring-mcp/schema/CreateItemInputSchema";
import { patchItemsFx } from "~studio/item-authoring/fx/patchItemsFx";
import { searchFn } from "~studio/item-authoring/fn/searchFn";
import { EditItemsInputSchema } from "~studio/authoring-mcp/schema/EditItemsInputSchema";
import { EditItemInputSchema } from "~studio/authoring-mcp/schema/EditItemInputSchema";
import { ItemCollectionInputSchema } from "~studio/authoring-mcp/schema/ItemCollectionInputSchema";
import type { ItemCollectionSectionSchema } from "~studio/authoring-mcp/schema/ItemCollectionSectionSchema";
import type { ItemSectionReadInputSchema } from "~studio/authoring-mcp/schema/ItemSectionReadInputSchema";
import { ItemSchema } from "~/item-definition/schema/ItemSchema";
import { JsonToolInputSchema } from "~studio/authoring-mcp/schema/JsonToolInputSchema";
import { createItemFx } from "~studio/authoring-mcp/fx/createItemFx";
import { editItemFx } from "~studio/authoring-mcp/fx/editItemFx";
import { notifyProjectChangedFx } from "~studio/authoring-mcp/fx/notifyProjectChangedFx";
import { readArtworkCollectionResultFn } from "~studio/authoring-mcp/fn/readArtworkCollectionResultFn";
import { escapeJsonLineSeparatorsFn } from "~/game-config-diagnostic/fn/escapeJsonLineSeparatorsFn";
import { readItemCollectionResultFn } from "~studio/authoring-mcp/fn/readItemCollectionResultFn";
import { readSingleLineValueFn } from "~/game-config-diagnostic/fn/readSingleLineValueFn";
import { readSchemaDetailTextFx } from "~studio/authoring-mcp/fx/readSchemaDetailTextFx";
import { registerGameplayDesignToolsFx } from "~studio/authoring-mcp/fx/registerGameplayDesignToolsFx";
import { createMcpEvidenceFx } from "~studio/authoring-mcp/fx/createMcpEvidenceFx";
import { registerTranslationToolsFx } from "~studio/authoring-mcp/fx/registerTranslationToolsFx";
import { registerNoteToolsFx } from "~studio/authoring-mcp/fx/registerNoteToolsFx";
import { registerSpaceToolsFx } from "~studio/authoring-mcp/fx/registerSpaceToolsFx";
import { registerAtmosphereToolsFx } from "~studio/authoring-mcp/fx/registerAtmosphereToolsFx";
import { registerItemSectionToolsFx } from "~studio/authoring-mcp/fx/registerItemSectionToolsFx";
import { resolveSchemaIdFx } from "~studio/authoring-mcp/fx/resolveSchemaIdFx";
import { parseToolInputJsonFx } from "~studio/authoring-mcp/fx/parseToolInputJsonFx";
import { McpJsonInputError } from "~studio/authoring-mcp/error/McpJsonInputError";
import type { StudioMcpConfigTools } from "~studio/authoring-mcp/type/StudioMcpConfigTools";
import { McpInputLimits } from "~studio/authoring-mcp/constant/McpInputLimits";

const ProjectInputSchema = z.object({}).strict().meta({
	$id: "urn:serakki:schema:mcp:project-input",
	title: "Project tool input",
	description: "The project summary tool accepts no arguments.",
});

const ArtworkPreviewInputSchema = z
	.object({
		token: ProjectDetailTokenSchema,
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
		token: OpaqueIdSchema.describe(
			"Copy the token from the preceding authoring read or receipt.",
		),
	})
	.strict()
	.meta({
		$id: "urn:serakki:schema:mcp:delete-resource-input",
		title: "Delete resource input",
		description: "Delete one discovered resource at the exact authoring publication.",
	});

const DeleteResourcesInputSchema = z
	.object({
		resourceUids: ProjectDataResourcesSchema.shape.resourceUids.describe(
			"1–4096 distinct exact resource UIDs; discover unused Artwork with artwork_collection({filter: 'unused'}).",
		),
		token: OpaqueIdSchema.describe(
			"Copy the token from the preceding authoring read or receipt.",
		),
	})
	.strict()
	.meta({
		$id: "urn:serakki:schema:mcp:delete-resources-input",
		title: "Delete resources input",
		description:
			"Delete a resource batch in one publication; any missing or referenced resource rejects the entire batch.",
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
		token: OpaqueIdSchema.describe(
			"Copy the token from the preceding authoring read or receipt.",
		),
	})
	.strict()
	.meta({
		$id: "urn:serakki:schema:mcp:rename-artwork-input",
		title: "Rename Artwork tool input",
		description: "An Artwork title change guarded by the current project token.",
	});

const BoardSnapshotInputSchema = z
	.object({
		space: RuntimeIdSchema.optional(),
	})
	.strict()
	.meta({
		$id: "urn:serakki:schema:mcp:board-snapshot-input",
		title: "Live Board snapshot input",
		description: "An optional Space; omitted means the current Space.",
	});

const RuntimeSnapshotInputSchema = RuntimeInspectionInputSchema.meta({
	$id: "urn:serakki:schema:mcp:runtime-snapshot-input",
	title: "Live Runtime snapshot input",
	description:
		"Optional exact itemId; sections require itemId and return only that item's counters, position or jobs. Omit sections for full diagnostics.",
});

const LineStatusInputSchema = z
	.object({
		ownerItemId: RuntimeIdSchema.describe(
			"The exact live owner item instance ID from a Board or Runtime snapshot.",
		),
	})
	.strict()
	.meta({
		$id: "urn:serakki:schema:mcp:line-status-input",
		title: "Live item production line status input",
		description:
			"One live Board item instance whose manual lines and active Jobs should be inspected.",
	});

const ItemReadInputSchema = z
	.object({
		token: ProjectDetailTokenSchema,
		collection: ItemCollectionInputSchema.pick({
			query: true,
			limit: true,
		})
			.optional()
			.describe("Original collection filters and limit for a stale Read restart."),
		itemUid: IdSchema.describe("The exact item UID returned by item_collection."),
		fields: z
			.array(ItemSchema.keyof())
			.min(1)
			.optional()
			.describe(
				"JSON only: select exact top-level authored fields. Omitted fields returns the complete Item. The JSON fields array explicitly marks a projection; A projection is not a complete Item; preserve selected nested values when preparing patches.",
			),
		format: z.enum([
			"text",
			"json",
		]),
	})
	.strict()
	.refine(({ fields, format }) => fields === undefined || format === "json", {
		path: [
			"fields",
		],
		message: "fields requires format: json.",
	})
	.meta({
		$id: "urn:serakki:schema:mcp:item-read-input",
		title: "Item read tool input",
		description: "Read an Item overview or its complete canonical configuration.",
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
		description: "Read canonical item configurations from one accepted project publication.",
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
			text: `Studio operation failed: ${errorTextFn(cause)}`,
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

/** Admit exact stored identities before any single-item projection. */
const readItemFx = Effect.fn("readMcpItemFx")(function* (
	project: ProjectPayloadSchema.Type & {
		readonly token: string;
	},
	itemUid: number,
	format: "text" | "json",
) {
	const item = project.config.itemById.get(itemUid);
	if (item !== undefined) return item;
	const items = Array.from(project.config.itemById.values()).sort((left, right) =>
		Order.String(left.title, right.title),
	);
	const suggestions = searchFn(items, String(itemUid))
		.slice(0, 3)
		.map(({ title, uid }) => ({
			uid,
			title,
			read: {
				name: "item_read",
				arguments: {
					itemUid: uid,
					format,
					token: project.token,
				},
			},
		}));
	const message = `Item ${readSingleLineValueFn(itemUid)} does not exist in the open project.`;
	if (suggestions.length === 0) return yield* Effect.fail(new Error(message));
	const hint = suggestions.map(
		({ title, read }) =>
			`- ${escapeJsonLineSeparatorsFn(JSON.stringify(title))} — ${formatMcpToolCallFn(read)}`,
	);
	return yield* Effect.fail(
		new McpReadSuggestionError({
			message: `${message}\nDid you mean:\n${hint.join("\n")}`,
			reads: suggestions.map(({ read }) => read),
			matches: suggestions.map(({ uid, title }) => ({
				uid,
				title,
			})),
		}),
	);
});

const readItemSectionsFn = (item: ItemSchema.Type, token: string) => {
	const sections: Array<{
		label: string;
		summary: string | number;
		read:
			| {
					name: "item_section_read";
					arguments: ItemSectionReadInputSchema.Type;
			  }
			| {
					name: "item_read";
					arguments: z.output<typeof ItemReadInputSchema>;
			  };
	}> = [];
	const addCollectionFn = (
		label: string,
		section: ItemCollectionSectionSchema.Type,
		summary: string | number | undefined,
	) => {
		if (summary === undefined) return;
		sections.push({
			label,
			summary,
			read: {
				name: "item_section_read",
				arguments: {
					itemUid: item.uid,
					token,
					section,
					view: "index",
				},
			},
		});
	};
	const formatCountFn = (count: number, noun: string) =>
		`${count} ${noun}${count === 1 ? "" : "s"}`;
	const formatLineCountFn = (count: number | undefined) =>
		count === undefined ? undefined : formatCountFn(count, "Line");

	addCollectionFn("Initial Counters", "counters", item.counters?.length || undefined);
	addCollectionFn("Conditions", "conditions", item.conditions.length || undefined);
	addCollectionFn(
		"Production",
		"production.lines",
		formatLineCountFn(item.production?.lines.length),
	);
	addCollectionFn(
		"Intervals",
		"interval",
		item.interval === undefined ? undefined : formatCountFn(item.interval.length, "Interval"),
	);

	if (item.interactions !== undefined) {
		sections.push({
			label: "Apply/Receive",
			summary: `${formatCountFn(item.interactions.length, "rule")}, ${formatCountFn(
				readInteractionOutcomeEntriesFn(item).reduce(
					(count, { outcome }) =>
						count +
						readOutcomeSetsFn(outcome).flatMap((set) =>
							readOutcomeRollsFn(set).flatMap(({ outcome }) => outcome),
						).length,
					0,
				),
				"direct Outcome",
			)}`,
			read: {
				name: "item_read",
				arguments: {
					itemUid: item.uid,
					token,
					format: "json",
				},
			},
		});
	}
	return sections;
};

const readItemDetailResultFx = Effect.fn("readItemDetailResultFx")(
	(
		project: ProjectPayloadSchema.Type & {
			readonly token: string;
		},
		itemUid: number,
	) =>
		Effect.gen(function* () {
			const item = yield* readItemFx(project, itemUid, "text");
			const sections = readItemSectionsFn(item, project.token);
			const text = [
				`Item: ${readSingleLineValueFn(item.title)}`,
				`Token: ${project.token}`,
				`UID: ${readSingleLineValueFn(item.uid)}`,
				`UI: ${item.ui}`,
				`Groups: ${(item.groups ?? []).map((group) => escapeJsonLineSeparatorsFn(JSON.stringify(group))).join(", ") || "none"}`,
				...(sections.length === 0
					? [
							"Authored sections: none",
						]
					: [
							"Authored sections:",
							...sections.map(
								({ label, summary, read }) =>
									`- ${label}: ${summary} — ${read.name}(${escapeJsonLineSeparatorsFn(JSON.stringify(read.arguments))})`,
							),
						]),
				...(item.description === undefined
					? []
					: [
							"Description:",
							...item.description
								.split(/\r\n|[\r\n\v\f\u001c-\u001e\u0085\u2028\u2029]/u)
								.map((line) => `  ${line}`),
						]),
			].join("\n");
			return readAuthoringTextResultFn(text, project.token, {
				reads: sections.map(({ read }) => read),
				matches: sections.map(({ label, summary }) => ({
					label,
					summary,
				})),
			});
		}),
);

const readItemJsonFx = Effect.fn("readItemJsonFx")(
	(
		project: ProjectPayloadSchema.Type & {
			readonly token: string;
		},
		itemUid: number,
		fields?: readonly (keyof ItemSchema.Type)[],
	) =>
		Effect.gen(function* () {
			const item = yield* readItemFx(project, itemUid, "json");
			return readAuthoringTextResultFn(
				JSON.stringify({
					token: project.token,
					fields,
					item:
						fields === undefined
							? item
							: Object.fromEntries(
									fields
										.filter((field) => Object.hasOwn(item, field))
										.map((field) => [
											field,
											item[field],
										]),
								),
				}),
				project.token,
			);
		}),
);

const readItemsJsonFn = (
	project: ProjectPayloadSchema.Type & {
		readonly token: string;
	},
	itemUids: ReadonlyArray<number>,
) => {
	const uniqueItemUids = [
		...new Set(itemUids),
	];
	const text = JSON.stringify({
		token: project.token,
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
	return readAuthoringTextResultFn(text, project.token);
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

const rejectResourceInUseFx = (cause: unknown) => {
	if (!(cause instanceof ProjectRepositoryError) || cause.resourceUsagePaths === undefined)
		return Effect.fail(cause);
	const paths = cause.resourceUsagePaths.slice(0, 20);
	const preview = paths.slice(0, 3);
	const hidden = cause.resourceUsagePaths.length - preview.length;
	const text = [
		`Studio operation failed: ${cause.message}`,
		...preview.map((path) => `- ${formatDiagnosticPathFn(path)}`),
		...(hidden > 0
			? [
					`${hidden} more reference path(s).`,
				]
			: []),
	].join("\n");
	return Effect.succeed({
		isError: true,
		structuredContent: {
			code: "RESOURCE_IN_USE",
			paths,
			omittedPaths: cause.resourceUsagePaths.length - paths.length,
		},
		content: [
			{
				type: "text" as const,
				text,
			},
		],
	});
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
		readonly readPreviewFx: (
			projectId: string,
			artworkId: number,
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
								new Error(
									`The open Studio project ${readSingleLineValueFn(projectId)} no longer exists.`,
								),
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
			const publishBoardCommandResultFx = (
				projectId: string,
				result: BoardCommandBatchResultSchema.Type,
				requestOrigin: string | undefined,
			) =>
				Effect.sync(() => {
					const screenshots: CallToolResult["content"] = [];
					const screenshotPublicationErrors: Array<{
						id: string;
						error: string;
					}> = [];
					for (const screenshot of result.screenshots) {
						try {
							const stored = storeBoardScreenshotFn(projectId, screenshot.dataUrl);
							const url =
								requestOrigin === undefined
									? undefined
									: new URL(
											`/api/board/screenshots/${stored.token}.png`,
											requestOrigin,
										).href;
							screenshots.push({
								type: "text",
								text: `Screenshot for command ID ${escapeJsonLineSeparatorsFn(JSON.stringify(screenshot.id))} (image/png, ${stored.bytes.byteLength} bytes).${url === undefined ? "" : ` Download: ${url}`}`,
							});
							screenshots.push({
								type: "image",
								data: stored.bytes.toString("base64"),
								mimeType: "image/png",
							});
						} catch (cause) {
							const error = errorTextFn(cause);
							screenshotPublicationErrors.push({
								id: screenshot.id,
								error,
							});
							screenshots.push({
								type: "text",
								text: `Screenshot for command ID ${escapeJsonLineSeparatorsFn(JSON.stringify(screenshot.id))} could not be published: ${error}. Earlier successful commands remain committed.`,
							});
						}
					}
					const isError =
						result.status === "failed" || screenshotPublicationErrors.length > 0;
					const status = isError ? "failed" : "success";
					const failure = isMatching(
						{
							failure: P._,
						},
						result,
					)
						? result.failure
						: undefined;
					const executionStatus = failure?.executionStatus ?? result.status;
					return {
						content: [
							{
								type: "text",
								text: `Result status: ${status}\n\nBoard execution status: ${executionStatus}\n\n${result.text}`,
							},
							...screenshots,
						],
						isError,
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
					} satisfies CallToolResult;
				});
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
										"Find Studio workflows with knowledge_search. Use Read for a section and the Full topic resource for the guide. Read complete JSON schemas through MCP resources using the schema ID named by the tool. Use schema for text, pointers or reference expansion. Project tools target the open Studio project. Copy structuredContent.token from the preceding authoring read or successful write. Large writes accept serialized JSON in input. For configuration analytics start with sql_schema.",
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
							const readArtworkProjectIdFx = () =>
								Effect.gen(function* () {
									const projectId =
										yield* readCurrentProjectIdFx(readProjectContextFn);
									// Artwork needs project membership without cloning its detached config.
									const root = yield* repository.readProjectRootFx(projectId);
									if (root === null)
										return yield* Effect.fail(
											new Error(
												`The open Studio project ${readSingleLineValueFn(projectId)} no longer exists.`,
											),
										);
									return projectId;
								});
							const prepareArtworkForToolFx = <Value, Failure>(
								token: string | undefined,
								readFx: (projectId: string) => Effect.Effect<Value, Failure>,
								restartArguments: Partial<
									Pick<
										ArtworkCollectionInputSchema.Type,
										"query" | "filter" | "limit" | "page"
									>
								> = {},
							) =>
								Effect.gen(function* () {
									if (token === undefined) {
										const value = yield* readFx(
											yield* readArtworkProjectIdFx(),
										);
										return () => ({
											kind: "image" as const,
											value,
										});
									}
									const restart = {
										name: "artwork_collection",
										arguments: restartArguments,
									};
									const before = yield* readProjectFx();
									const stale = readStaleProjectReadResultFn(
										token,
										before.token,
										restart,
									);
									if (stale !== undefined)
										return () => ({
											kind: "stale" as const,
											result: stale,
										});
									const rendered = yield* Effect.result(readFx(before.projectId));
									const after = yield* repository.readProjectSnapshotFx(
										before.projectId,
									);
									const publicationToken = isMatching(
										{
											status: "changed",
										},
										after,
									)
										? after.authoringToken
										: undefined;
									// The route can change while the snapshot read or callback runner settles.
									return () => {
										const changed = readStaleProjectReadResultFn(
											token,
											readProjectContextFn() === before.projectId
												? publicationToken
												: undefined,
											restart,
										);
										if (changed !== undefined)
											return {
												kind: "stale" as const,
												result: changed,
											};
										return {
											kind: "image" as const,
											value: Result.getOrThrowWith(
												rendered,
												(failure) => failure,
											),
										};
									};
								});
							server.registerTool(
								"board_command",
								{
									annotations: StudioToolAnnotations.replace,
									description: `Run ordered commands on the ephemeral Board; optional atMs schedules rows locally. camera uses an absolute pose, pointer uses continuous Board cells with optional itemUid, and button uses {down}. reset optionally accepts {spaceUid} to start a fresh Board there without changing Project Start. response:text omits structured duplication, response:full (default) keeps typed results. runtime data.sections selects counters/position/jobs for one itemId; omitted sections retain full diagnostics. board and board_snapshot only read; show_space data:{space} explicitly displays an already initialized exact runtime Space ID (not authored UID), waits for the rendered target, and never initializes, resets or advances simulation. board data may be omitted; auto-opens Board with draft Save/Discard/Cancel admission. Manual mode is required for mutations/Tick. relocate_item is an exact debug transfer to initialized targetSpace without Apply/Receive; requires an ephemeral session. set_time assigns game minutes without a Tick. screenshot waits for settled lighting when playback is stopped. Failure stops later steps without rollback; a failed step may have applied effects. Read a snapshot before recovery. In full responses, structuredContent owns step outcomes and screenshotPublicationErrors; executionStatus unknown and requested cancellation leave settlement unconfirmed. remove_item destroys owned Inventories; cancel_job does not refund material. Screenshots return PNGs/URLs. Set publishEvidence:true to capture commands and step outcomes as an evidence resource; its URI is returned in text and, for full responses, structuredContent.evidenceUri. Result schemas: ${JSON.stringify(yield* resolveSchemaIdFx(BoardCommandStepSchema))}, ${JSON.stringify(yield* resolveSchemaIdFx(BoardCommandRequestFailureSchema))}.`,
									inputSchema:
										yield* createCatalogInputSchemaFx(BoardCommandInputSchema),
								},
								async (input, context) => {
									let dispatched = false;
									try {
										const { projectId, result, capture } = await runPromiseFn(
											Effect.gen(function* () {
												const epoch = readProjectContextEpochFn();
												const project = yield* readProjectFx();
												const { commands, publishEvidence } =
													BoardCommandInputSchema.parse(input);
												dispatched = true;
												return {
													projectId: project.projectId,
													capture:
														publishEvidence === true
															? {
																	epoch,
																	commands,
																}
															: undefined,
													result: yield* boardCommandFx(
														project.projectId,
														commands,
													),
												};
											}),
											context.mcpReq.signal,
										);
										// Publication runs after the cancellable Board dispatch has settled.
										const response = Effect.runSync(
											publishBoardCommandResultFx(
												projectId,
												result,
												requestOrigin,
											),
										);
										const presentFn = (value: CallToolResult) =>
											formatBoardCommandResponseFn(
												value,
												result,
												input.response,
											);
										if (capture === undefined) return presentFn(response);
										const evidence = Effect.runSync(
											boardEvidence.publishFx({
												epoch: capture.epoch,
												projectId,
												segment: "batch",
												name: "Board batch evidence",
												text: JSON.stringify({
													projectId,
													commands: capture.commands,
													...response.structuredContent,
												}),
											}),
										);
										return presentFn({
											...response,
											structuredContent: {
												...response.structuredContent,
												...("uri" in evidence
													? {
															evidenceUri: evidence.uri,
														}
													: {
															evidenceUnavailable:
																evidence.unavailable,
														}),
											},
										});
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
										"Read Board runtime without advancing time. With itemId, sections:[counters,position,jobs] returns readable selected fields for that exact item only; jobs exclude descendants. Omit sections for complete untruncated diagnostics (potentially enormous). Missing identities fail explicitly.",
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
															sections: input.sections,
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
														if (
															isMatching(
																{
																	item: P._,
																},
																step.result,
															)
														)
															return Effect.succeed(
																formatRuntimeInspectionFn(
																	step.result,
																),
															);
														const heading =
															input.itemId === undefined
																? "Complete runtime snapshot (all canonical fields):"
																: `Runtime details for live item instance ${escapeJsonLineSeparatorsFn(JSON.stringify(input.itemId))}:`;
														return Effect.succeed(
															`${heading}\n${escapeJsonLineSeparatorsFn(JSON.stringify(step.result))}`,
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
										"Read compact live Board identities/state as {instances,missingItemIds}, without advancing time or hydrating definitions. Optional itemIds/itemUid/itemUids/space filters intersect; filtered-out existing IDs are not missing. Board opens automatically. Use an instances batch step between mutations; see knowledge topic board for locations/termination.",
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
									description: `Read one live owner without advancing time. structuredContent separates immediate Line start blockers and active Jobs with remainingMs, continuation status and blockers. No Item definitions; zero remaining time is not completion. Result schema ${JSON.stringify(yield* resolveSchemaIdFx(BoardLineStatusSchema))}; knowledge topic board.`,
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
							for (const { topic, description, uri } of knowledge.topics) {
								const mimeType = "text/markdown";
								server.registerResource(
									topic,
									uri,
									{
										description,
										mimeType,
									},
									async (_, context) => {
										const { text } = await runPromiseFn(
											knowledge.readFx({
												topic,
											}),
											context.mcpReq.signal,
										);
										return {
											contents: [
												{
													uri,
													mimeType,
													text,
												},
											],
										};
									},
								);
							}
							server.registerTool(
								"knowledge",
								{
									annotations: StudioToolAnnotations.readOnly,
									description:
										"Read the overview, authoring/gameplay topic indexes, a complete focused subtopic (e.g. authoring-spaces), patterns, board, or exact excerpts [{topic,startLine,endLine}]. Indexes return complete-topic calls in text and structuredContent.reads. knowledge_search returns exact section excerpt calls. Excerpt bounds are 1-based inclusive; choose topic or excerpts. Up to 12 ranges and 32 KiB; invalid reads fail without partial output. No open project needed.",
									inputSchema:
										yield* createCatalogInputSchemaFx(KnowledgeInputSchema),
								},
								async (input) =>
									runToolFn(
										knowledge.readFx(input).pipe(
											Effect.map(({ text, ...navigation }) =>
												navigation.reads.length === 0
													? text
													: {
															content: [
																{
																	type: "text" as const,
																	text,
																},
															],
															structuredContent: navigation,
														},
											),
										),
									),
							);
							server.registerTool(
								"knowledge_search",
								{
									annotations: StudioToolAnnotations.readOnly,
									description:
										"Find handbook sections by goal using 1–6 independent English queries. Use Read or structuredContent.reads for the exact section, and the Full topic resource URI or matches[].topicUri for the complete guide. Up to 12 results and 8 KiB of text, with omissions reported. No open project needed.",
									inputSchema: yield* createCatalogInputSchemaFx(
										KnowledgeSearchInputSchema,
									),
								},
								async (input) =>
									runToolFn(
										knowledge.searchFx(input).pipe(
											Effect.map(({ text, ...navigation }) => ({
												content: [
													{
														type: "text" as const,
														text,
													},
												],
												structuredContent: navigation,
											})),
										),
									),
							);
							for (const { id, uri } of schemaResources) {
								const mimeType = "application/schema+json";
								server.registerResource(
									id,
									uri,
									{
										mimeType,
									},
									async (_, context) => {
										const text = await runPromiseFn(
											readSchemaDetailTextFx(schemas, id),
											context.mcpReq.signal,
										);
										return {
											contents: [
												{
													uri,
													mimeType,
													text,
												},
											],
										};
									},
								);
							}
							server.registerTool(
								"schema",
								{
									annotations: StudioToolAnnotations.readOnly,
									description:
										"Inspect a registered schema by exact id. Complete JSON documents are also MCP resources named by their schema IDs. Required format: text or json. Optional RFC 6901 pointer selects before resolveDepth 0–2 expansion; fragments omit parent constraints and text required/optional labels are local. Remaining refs retain identity. Invalid paths or source/output above 64 KiB fail; narrow pointer/depth. No open project needed.",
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
										description: `Create a saved Item with generated Item UID and Studio defaults. Supply an explicit UID for every owned Line. Action interface or activation requires exactly one Production recipe. Input schema: ${JSON.stringify(schemaId)}.`,
										inputSchema:
											yield* createCatalogInputSchemaFx(JsonToolInputSchema),
									},
									async ({ input }) =>
										runToolFn(
											parseToolInputJsonFx(input, CreateItemInputSchema).pipe(
												Effect.flatMap((decodedInput) =>
													writeProjectFx(decodedInput.token, (project) =>
														createItemFx({
															input: decodedInput,
															notifyProjectChangedFn,
															project,
														}),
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
										description: `Replace supplied top-level Item values; omitted fields stay, null clears optional fields. Read JSON before replacing nested values. Prefer edit_items for multiple Items. Read the input schema MCP resource ${JSON.stringify(schemaId)} for the serialized payload.`,
										inputSchema:
											yield* createCatalogInputSchemaFx(JsonToolInputSchema),
									},
									async ({ input }) =>
										runToolFn(
											parseToolInputJsonFx(input, EditItemInputSchema).pipe(
												Effect.flatMap((decodedInput) =>
													writeProjectFx(decodedInput.token, (project) =>
														editItemFx({
															input: decodedInput,
															notifyProjectChangedFn,
															project,
														}),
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
									description: `Patch 1–20 distinct Items with one token, commit and Board reset. Invalid/stale input writes nothing; filesystem commit is best-effort. Input schema: ${JSON.stringify(yield* resolveSchemaIdFx(EditItemsInputSchema))}.`,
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
											return yield* writeProjectFx(decoded.token, (project) =>
												Effect.gen(function* () {
													yield* patchItemsFx({
														items: decoded.items,
														revision: project.revision,
														project,
													});
													yield* notifyProjectChangedFx(
														notifyProjectChangedFn,
														project.projectId,
													);
													return createItemMutationResultFn({
														itemUids: decoded.items.map(
															({ itemUid }) => itemUid,
														),
														text: [
															`Edited ${decoded.items.length} items.`,

															...decoded.items.map(
																({ itemUid, patch }, index) =>
																	`${index + 1}. ${itemUid}: ${Object.keys(patch).sort().join(", ")}`,
															),
														].join("\n"),
													});
												}),
											);
										}),
									),
							);

							yield* restoreFx(
								registerGameplayDesignToolsFx({
									notifyProjectChangedFn,
									publishValidationReportFx: validationReports.publishFx,
									readValidationReportEpochFn: readProjectContextEpochFn,
									readProjectFx,
									readNotesFx,
									writeProjectFx,
									repository,
									runToolFn,
									server,
								}).pipe(Effect.provideService(EngineImage, image)),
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
							server.registerTool(
								"delete_resource",
								{
									annotations: StudioToolAnnotations.guardedReplace,
									description:
										"Delete an exact resource and sidecar. Artwork/Image usages block deletion with structuredContent {code: RESOURCE_IN_USE, paths, omittedPaths}. Music/SFX assignments and Note links are cleaned automatically. Requires current token.",
									inputSchema:
										yield* createCatalogInputSchemaFx(
											DeleteResourceInputSchema,
										),
								},
								async ({ resourceUid, token }) =>
									runToolFn(
										writeProjectFx(token, (project, repository) =>
											Effect.gen(function* () {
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
												yield* repository.deleteResourceFx({
													projectId: project.projectId,
													expectedRevision: project.revision,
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
												].join("\n");
											}),
										).pipe(Effect.catch(rejectResourceInUseFx)),
									),
							);
							server.registerTool(
								"delete_resources",
								{
									annotations: StudioToolAnnotations.guardedReplace,
									description:
										'Delete 1–4096 resources and visual sidecars in one authoring publication. Discover unused Artwork with artwork_collection({filter: "unused"}). Any missing or referenced resource rejects the whole batch. RESOURCE_IN_USE returns exact paths. Cleans audio assignments and Note links; requires current token.',
									inputSchema: yield* createCatalogInputSchemaFx(
										DeleteResourcesInputSchema,
									),
								},
								async ({ resourceUids, token }) =>
									runToolFn(
										writeProjectFx(token, (project, repository) =>
											Effect.gen(function* () {
												yield* repository.deleteResourcesFx({
													projectId: project.projectId,
													expectedRevision: project.revision,
													resourceUids,
												});
												yield* notifyProjectChangedFx(
													notifyProjectChangedFn,
													project.projectId,
												);
												return {
													content: [
														{
															type: "text" as const,
															text: `Deleted ${resourceUids.length} resources.`,
														},
													],
													structuredContent: {
														resourceUids,
													},
												};
											}),
										).pipe(Effect.catch(rejectResourceInUseFx)),
									),
							);
							server.registerTool(
								"item_collection",
								{
									annotations: StudioToolAnnotations.readOnly,
									description:
										"Discover paged Item identities and exact text item_read calls in structuredContent. response:full adds previews, selection facts and complete JSON read calls. Use structuredContent.reads for details, or previous/continue for adjacent result pages. Studio fuzzy search uses complete descriptions.",
									inputSchema:
										yield* createCatalogInputSchemaFx(
											ItemCollectionInputSchema,
										),
								},
								async (input) =>
									runToolFn(
										readProjectFx().pipe(
											Effect.map((project) =>
												readItemCollectionResultFn(project, input),
											),
										),
									),
							);
							server.registerTool(
								"artwork_collection",
								{
									annotations: StudioToolAnnotations.readOnly,
									description:
										"Discover paged Artwork identities/types using Studio usage, Material channel (albedo, normal, roughness, metallic, specular, translucency, thickness, emissive, glow) and fuzzy-search filters. Use Preview or structuredContent.preview for an atlas, and structuredContent.previous/continue to change pages with the same filters.",
									inputSchema: yield* createCatalogInputSchemaFx(
										ArtworkCollectionInputSchema,
									),
								},
								async (input) =>
									runToolFn(
										readProjectFx().pipe(
											Effect.map((project) =>
												readArtworkCollectionResultFn(project, input),
											),
										),
									),
							);
							server.registerTool(
								"rename_artwork",
								{
									annotations: StudioToolAnnotations.guardedReplace,
									description:
										"Rename Artwork metadata with the current token; preserves UID/image/references. Empty title, missing or non-Artwork ID reject.",
									inputSchema:
										yield* createCatalogInputSchemaFx(RenameArtworkInputSchema),
								},
								async ({ artworkId, title, token }) =>
									runToolFn(
										writeProjectFx(token, (project, repository) =>
											Effect.gen(function* () {
												const artwork = project.resources.find(
													({ uid }) => uid === artworkId,
												);
												if (artwork?.type !== "artwork")
													return yield* Effect.fail(
														new Error(
															`Artwork ${artworkId} does not exist in the open project.`,
														),
													);
												yield* repository.saveResourceMetadataFx({
													projectId: project.projectId,
													resourceUid: artworkId,
													title,
													expectedRevision: project.revision,
												});
												yield* notifyProjectChangedFx(
													notifyProjectChangedFn,
													project.projectId,
												);
												return [
													"Renamed Artwork.",
													`Artwork UID: ${artworkId}`,
													`Title: ${JSON.stringify(title)}`,
												].join("\n");
											}),
										),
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
										"Import a ChatGPT-provided square image as new Artwork using its top-level file object and current project token. Downloads the temporary HTTPS URL; Studio import creates a fresh UID and converts to lossless AVIF. Success returns structuredContent.artworkId and structuredContent.token for preview or rename. Does not assign it to an Item.",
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
											const publication = yield* readProjectFx();
											if (publication.token !== input.token)
												return yield* Effect.fail(
													new ProjectRepositoryError({
														operation: "upsert-resource",
														reason: "snapshot-conflict",
														message:
															"The open project no longer matches this token. Repeat the authoring read before importing.",
													}),
												);
											const bytes = yield* downloadStudioArtworkFileFx(
												input.file.download_url,
												writeDownloadDiagnosticFx,
											);
											return yield* writeProjectFx(input.token, (project) =>
												Effect.gen(function* () {
													const imported =
														yield* importStudioRemoteArtworkFx({
															input: {
																file: input.file,
																revision: project.revision,
															},
															downloadBytesFx: () =>
																Effect.succeed(bytes),
															isProjectCurrentFn: () =>
																readProjectContextFn() ===
																project.projectId,
															projectId: project.projectId,
															repository,
														});
													yield* notifyProjectChangedFx(
														notifyProjectChangedFn,
														project.projectId,
													);
													return {
														content: [
															{
																type: "text" as const,
																text: `Imported Artwork ${JSON.stringify(imported.resource.title)}. Artwork UID: ${imported.resource.uid}. Source file ID: ${input.file.file_id}.`,
															},
														],
														structuredContent: {
															artworkId: imported.resource.uid,
														},
													};
												}),
											);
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
								async ({ artworkId, token }) => {
									try {
										const admitArtworkFn = await runPromiseFn(
											prepareArtworkForToolFx(
												token,
												(projectId) => readPreviewFx(projectId, artworkId),
												{
													query: String(artworkId),
												},
											),
										);
										const result = admitArtworkFn();
										if (
											isMatching(
												{
													kind: "stale",
												},
												result,
											)
										)
											return result.result;
										const preview = result.value;
										const url =
											requestOrigin === undefined
												? undefined
												: new URL(
														`/api/artworks/${encodeURIComponent(artworkId)}/preview`,
														requestOrigin,
													);
										if (token !== undefined)
											url?.searchParams.set(
												"pin",
												readArtworkDownloadPinFn(token),
											);
										return {
											content: [
												{
													type: "text" as const,
													text: `Artwork ${readSingleLineValueFn(artworkId)} (image/png, ${preview.bytes.byteLength} bytes).${url === undefined ? "" : ` Download: ${url.href}`}`,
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
										"View 1–9 Artwork images in input order as a PNG grid and public URL. On STALE_PROJECT_SNAPSHOT, pass structuredContent.restart to callTool.",
									inputSchema:
										yield* createCatalogInputSchemaFx(ArtworkAtlasInputSchema),
								},
								async ({ artworks, token, collection }) => {
									try {
										const admitArtworkFn = await runPromiseFn(
											prepareArtworkForToolFx(
												token,
												(projectId) => readAtlasFx(projectId, artworks),
												collection === undefined
													? undefined
													: {
															...collection,
															page: 1,
														},
											),
										);
										const result = admitArtworkFn();
										if (
											isMatching(
												{
													kind: "stale",
												},
												result,
											)
										)
											return result.result;
										const atlas = result.value;
										const url =
											requestOrigin === undefined
												? undefined
												: new URL("/api/artworks/atlas", requestOrigin);
										url?.searchParams.set("artworks", JSON.stringify(artworks));
										if (token !== undefined)
											url?.searchParams.set(
												"pin",
												readArtworkDownloadPinFn(token),
											);
										return {
											content: [
												{
													type: "text" as const,
													text: `Artwork atlas (${atlas.columns} x ${atlas.rows}, image/png, ${atlas.bytes.byteLength} bytes). Cells in row-major order:\n${artworks.map((artwork, index) => `${index + 1}. ${readSingleLineValueFn(artwork.artworkId)}`).join("\n")}${url === undefined ? "" : `\nDownload: ${url.href}`}`,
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
							server.registerTool(
								"item_read",
								{
									annotations: StudioToolAnnotations.readOnly,
									description:
										"Read one Item and token. Text lists authored sections, Line counts and calls for collection indexes. Pass entries from structuredContent.reads directly to callTool. JSON returns the complete Item configuration unless fields explicitly selects top-level fields. Use fields for appearance and item_section_read for individual Lines. An unknown UID fails and can suggest up to three exact item_read calls.",
									inputSchema:
										yield* createCatalogInputSchemaFx(ItemReadInputSchema),
								},
								async ({ itemUid, format, token, collection, fields }) =>
									runToolFn(
										readProjectFx().pipe(
											Effect.flatMap(
												(
													project,
												): Effect.Effect<
													string | CallToolResult,
													Error
												> => {
													const stale = readStaleProjectReadResultFn(
														token,
														project.token,
														{
															name: "item_collection",
															arguments:
																collection === undefined
																	? {
																			query: itemUid,
																		}
																	: {
																			...collection,
																			page: 1,
																		},
														},
													);
													if (stale !== undefined)
														return Effect.succeed(stale);
													return format === "json"
														? readItemJsonFx(project, itemUid, fields)
														: readItemDetailResultFx(project, itemUid);
												},
											),
										),
									),
							);
							server.registerTool(
								"items_json",
								{
									description:
										"Read selected complete Items from one publication: {token,items,missingItemUids}. Deduplicates IDs in first-request order; use the token for writes.",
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
import { readOutcomeSetsFn } from "~/outcome/fn/readOutcomeSetsFn";
import { readOutcomeRollsFn } from "~/outcome/fn/readOutcomeRollsFn";
import { readInteractionOutcomeEntriesFn } from "~/item-apply-receive/fn/readInteractionOutcomeEntriesFn";
