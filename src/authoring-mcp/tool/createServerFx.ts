import { BoardCommandRequestFailureSchema } from "~/editor-board/schema/BoardCommandRequestFailureSchema";
import { BoardCommandStepSchema } from "~/editor-board/schema/BoardCommandStepSchema";
import { RuntimeInstancesInputSchema } from "~/authoring-mcp/schema/RuntimeInstancesInputSchema";
import { ProjectRepository } from "~/project-authoring/service/ProjectRepository";
import { EditorToolAnnotations } from "./EditorToolAnnotations";
import { registerGraphToolsFn } from "./registerGraphToolsFn";
import { formatVersionFn } from "~/game-version/fn/formatVersionFn";
import { McpServer } from "@modelcontextprotocol/server";
import { Context, Effect, Semaphore } from "effect";
import { z } from "zod";
import { KnowledgeInputSchema } from "./KnowledgeInputSchema";
import { KnowledgeSearchInputSchema } from "./KnowledgeSearchInputSchema";
import { createKnowledgeFx } from "~/authoring-mcp/fx/createKnowledgeFx";
import knowledgeOverview from "../knowledge.md?raw";
import knowledgeAuthoring from "../knowledge-authoring.md?raw";
import knowledgeGameplay from "../knowledge-gameplay.md?raw";
import knowledgePatterns from "../knowledge-patterns.md?raw";
import knowledgeBoard from "../knowledge-board.md?raw";

import { SerakkiAppVersion } from "~shared/SerakkiAppMetadata";
import type { Project } from "~/project-authoring/type/Project";
import type { OwnedEditorProjectRepository } from "~/project-authoring/service/EditorProjectServiceOwnership";
import { IdSchema } from "~/game-value/schema/IdSchema";
import { ResourceMetadataSchema } from "~/game-config-resource/schema/ResourceMetadataSchema";
import { NonNegativeIntegerSchema } from "~/game-value/schema/NonNegativeIntegerSchema";
import type { LineSchema } from "~/production-line/schema/LineSchema";
import { ArtworkCollectionInputSchema } from "./ArtworkCollectionInputSchema";
import type { readArtworkPreviewFx } from "~/authoring-mcp/fx/readArtworkPreviewFx";
import type { readArtworkAtlasFx } from "~/authoring-mcp/fx/readArtworkAtlasFx";
import { ArtworkAtlasInputSchema } from "~/authoring-mcp/schema/ArtworkAtlasInputSchema";
import { ArtworkImportInputSchema } from "~/authoring-mcp/schema/ArtworkImportInputSchema";
import { importEditorRemoteArtworkFx } from "~/resource-authoring/fx/importEditorRemoteArtworkFx";
import { downloadEditorArtworkFileFx } from "~/resource-authoring/fx/downloadEditorArtworkFileFx";
import { createProjectGraphFx } from "~/graph/fx/createProjectGraphFx";
import { GraphQueryError } from "~/graph/error/GraphQueryError";
import type { ProjectGraphSnapshot } from "~/graph/type/ProjectGraphSnapshot";
import { BoardCommandSchema } from "~/authoring-mcp/schema/BoardCommandSchema";
import type { BoardCommandBatchResultSchema } from "~/editor-board/schema/BoardCommandBatchResultSchema";
import { CreateItemInputSchema } from "./CreateItemInputSchema";
import { EditItemLinesInputSchema } from "./EditItemLinesInputSchema";
import { editLinesFx } from "~/item-authoring/fx/editLinesFx";
import { EditItemInputSchema } from "./EditItemInputSchema";
import { CreateItemLineInputSchema } from "./CreateItemLineInputSchema";
import { DeleteItemLineInputSchema } from "./DeleteItemLineInputSchema";
import { ReplaceItemLineInputSchema } from "./ReplaceItemLineInputSchema";
import { ItemCollectionInputSchema } from "./ItemCollectionInputSchema";
import { JsonToolInputSchema } from "./JsonToolInputSchema";
import { createItemFx } from "./createItemFx";
import { editItemFx } from "./editItemFx";
import { orderLinesFx } from "~/item-authoring/fx/orderLinesFx";
import { ItemLineOrderInputSchema } from "./ItemLineOrderInputSchema";
import { notifyProjectChangedFx } from "./notifyProjectChangedFx";
import { mutateItemLineFx } from "./mutateItemLineFx";
import { readArtworkCollectionTextFn } from "./fn/readArtworkCollectionTextFn";
import { readItemCollectionTextFn } from "./fn/readItemCollectionTextFn";
import { readSchemaDetailTextFx, schemaDetailResolveDepthLimit } from "./readSchemaDetailTextFx";
import { registerGameplayDesignToolsFn } from "./registerGameplayDesignTools";
import { registerNoteToolsFn } from "./registerNoteTools";
import { registerTemplateToolsFn } from "./registerTemplateTools";
import { resolveSchemaId } from "./resolveSchemaId";
import { parseToolInputJsonFx } from "./parseToolInputJsonFx";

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
		space: NonNegativeIntegerSchema.optional(),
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

const ItemDetailInputSchema = z
	.object({
		itemUid: IdSchema.describe("The exact item UID returned by item_collection."),
	})
	.strict()
	.meta({
		$id: "urn:serakki:schema:mcp:item-detail-input",
		title: "Item detail tool input",
		description: "The identity of the item whose simplified detail is requested.",
	});

const ItemJsonInputSchema = z
	.object({
		itemUid: IdSchema.describe("The exact item UID returned by item_collection."),
	})
	.strict()
	.meta({
		$id: "urn:serakki:schema:mcp:item-json-input",
		title: "Item configuration tool input",
		description: "The identity of the item whose canonical configuration is requested.",
	});

const ItemLineJsonInputSchema = z
	.object({
		itemUid: IdSchema.describe("The exact item UID returned by item_collection."),
		lineUid: IdSchema.describe("The exact line UID returned by item_lines or item_json."),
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

const SchemaJsonInputSchema = z
	.object({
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
		$id: "urn:serakki:schema:mcp:schema-json-input",
		title: "Schema detail tool input",
		description: "The exact registered schema identity to read.",
	});

const errorTextFn = (cause: unknown) => {
	if (cause instanceof GraphQueryError) return `${cause.reason}: ${cause.message}`;
	if (cause instanceof Error) return cause.message;
	return String(cause);
};

const readProjectTextFn = (project: Project) => {
	const avatarResourceUids = Object.entries(project.config.resources)
		.filter(([role]) => role.startsWith("avatar-"))
		.map(([, resourceUid]) => resourceUid);
	return [
		`Title: ${project.title}`,
		`Project ID: ${project.projectId}`,
		`Game ID: ${project.config.meta.id}`,
		`Serapack version: ${formatVersionFn(project.version)}`,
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
		`Templates: ${project.config.templates?.length ?? 0} (template_collection)`,
	].join("\n");
};

/** Admit exact stored identities before any single-item projection. */
const readItemFx = Effect.fn("readMcpItemFx")(function* (project: Project, itemUid: string) {
	const item = project.config.itemById.get(itemUid);
	if (item === undefined)
		return yield* Effect.fail(new Error(`Item ${itemUid} does not exist in the open project.`));
	return item;
});

const readItemDetailTextFx = Effect.fn("readItemDetailTextFx")(
	(project: Project, itemUid: string) =>
		Effect.gen(function* () {
			const item = yield* readItemFx(project, itemUid);
			return [
				`Item: ${item.title}`,
				`Revision: ${project.revision}`,
				`UID: ${item.uid}`,
				`UI: ${item.ui}`,
				...(item.description === undefined
					? []
					: [
							"Description:",
							...item.description.split("\n").map((line) => `  ${line}`),
						]),
			].join("\n");
		}),
);

const readItemJsonFx = Effect.fn("readItemJsonFx")((project: Project, itemUid: string) =>
	Effect.gen(function* () {
		const item = yield* readItemFx(project, itemUid);
		return JSON.stringify(
			{
				revision: project.revision,
				item,
			},
			null,
			2,
		);
	}),
);

const readItemLineJsonFx = Effect.fn("readItemLineJsonFx")(
	(project: Project, itemUid: string, lineUid: string) =>
		Effect.gen(function* () {
			const item = yield* readItemFx(project, itemUid);
			const line = item.lines.find(({ uid }) => uid === lineUid);
			if (line === undefined)
				return yield* Effect.fail(
					new Error(`Line ${lineUid} does not exist on item ${itemUid}.`),
				);
			return JSON.stringify(
				{
					revision: project.revision,
					itemUid,
					line,
				},
				null,
				2,
			);
		}),
);

const readItemLinesTextFx = Effect.fn("readItemLinesTextFx")((project: Project, itemUid: string) =>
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
								`  Default: ${line.default}; Trigger: ${line.trigger}${line.terminationCause === undefined ? "" : `; Termination cause: ${line.terminationCause}`}; Weight: ${line.weight}; Show: ${line.show}; Enable: ${line.enable}`,
							].join("\n"),
						),
					]),
		].join("\n");
	}),
);

const readItemLinesJsonFn = (project: Project, references: ReadonlyArray<ItemLineReference>) => {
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
	return JSON.stringify(
		{
			revision: project.revision,
			lines,
			issues,
		},
		null,
		2,
	);
};

const readItemsJsonFn = (project: Project, itemUids: ReadonlyArray<string>) => {
	const uniqueItemUids = [
		...new Set(itemUids),
	];
	return JSON.stringify(
		{
			revision: project.revision,
			items: uniqueItemUids.flatMap((itemUid) => {
				const item = project.config.itemById.get(itemUid);
				return item === undefined
					? []
					: [
							item,
						];
			}),
			missingItemUids: uniqueItemUids.filter(
				(itemUid) => !project.config.itemById.has(itemUid),
			),
		},
		null,
		2,
	);
};

const readCurrentProjectIdFx = (readProjectContextFn: () => string | undefined) =>
	Effect.try({
		try: () => {
			const current = readProjectContextFn();
			if (current === undefined)
				throw new Error(
					"No editor project is currently open. Open a project in Serakki before using editor tools.",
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
				new Error(`The open editor project ${projectId} no longer exists.`),
			);
		return project;
	});

/** Creates the synchronous server factory required by the MCP HTTP handler. */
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
		writeDownloadDiagnosticFx,
		runPromiseFn: runCallbackFn,
	}: {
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
		readonly repository: OwnedEditorProjectRepository;
		readonly boardCommandFx: (
			projectId: string,
			commands: BoardCommandSchema.Type["commands"],
		) => Effect.Effect<BoardCommandBatchResultSchema.Type, unknown, never>;
		readonly writeDownloadDiagnosticFx?: (body: string) => Effect.Effect<void, unknown, never>;

		readonly runPromiseFn: <Value, Error>(
			effect: Effect.Effect<Value, Error, never>,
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
			) => runCallbackFn(effect.pipe(Effect.provideContext(callbackContext)));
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
			const knowledge = yield* createKnowledgeFx({
				overview: knowledgeOverview,
				authoring: knowledgeAuthoring,
				gameplay: knowledgeGameplay,
				patterns: knowledgePatterns,
				board: knowledgeBoard,
			});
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
								new Error(`The open editor project ${projectId} no longer exists.`),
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
				if ("failure" in result) return Effect.fail(new Error(result.failure.message));
				if (result.status === "failed") return Effect.fail(new Error(result.text));
				return Effect.succeed(result);
			};
			const createServerFn = (requestOrigin: string | undefined) => {
				const runToolFn = async (
					effect: Effect.Effect<string, unknown, ProjectRepository>,
				) => {
					try {
						return {
							content: [
								{
									type: "text" as const,
									text: await runPromiseFn(effect),
								},
							],
						};
					} catch (cause) {
						return {
							isError: true,
							content: [
								{
									type: "text" as const,
									text: `Editor operation failed: ${errorTextFn(cause)}`,
								},
							],
						};
					}
				};
				const server = new McpServer(
					{
						name: "serakki-editor",
						version: SerakkiAppVersion,
					},
					{
						instructions:
							"Every project tool targets only the project currently open in the Serakki editor. Read knowledge before non-trivial authoring: omission returns a short overview; select topic authoring, gameplay, patterns or board for focused semantics and examples. Use knowledge_search for short section discovery, then knowledge excerpts for multiple exact 1-based inclusive line ranges. Use schema for concise field and constraint inspection, and schema_json for exact data shapes. Tools without a format suffix return concise formatted text. Tools ending in _json return one valid JSON document; plural names hold multiple results with shared metadata. No JSONL tools are exposed. Structurally large create and edit inputs are serialized JSON strings: retrieve the exact schema named by their tool description through schema_json with optional resolveDepth (0–2) to inline registered references. Remaining $refs can be read through schema_json again. Create and edit tools persist canonical saved editor state. For board templates, start with template_collection, then template_detail (text) or template_json (canonical JSON); use focused template mutations instead of replacing the project templates array.",
					},
				);
				const readProjectFx = () => readCurrentProjectFx(readProjectContextFn);
				server.registerTool(
					"board_command",
					{
						annotations: EditorToolAnnotations.replace,
						description: `Run up to 64 ordered commands against the ephemeral Editor Board. Before any step, automatically open the Board page of the currently open project, preserving its runtime and mode. An already open Board is reused. Unsaved edits require the Editor Save / Discard / Cancel decision; commands wait for that decision. Cancel, blocked or failed navigation, an existing route transition, or a project that is no longer open rejects the request before any step runs. This tool does not switch projects. Every command requires a unique top-level id within the batch; the Markdown log echoes that id with each result, failure, or skipped step. reset restarts the Board from its authored start state. Set mode to manual before mutating actions or tick. spawn_item cheats an item onto an exact free Space/x/y cell. remove_item takes a live itemId and performs canonical cheat removal in Manual mode: ordinary active or queued Jobs block removal (use cancel_job and clear_queue first); terminal work is cancelled, buffered inputs return through ordinary placement, and owned Inventories are destroyed with their contents. Job-consumed or reserved material cannot be targeted. Missing IDs or blocked input returns fail without changing runtime. Removal does not run termination lines, advance time, reset Board or edit the project. Its result identifies the removed itemId, itemUid and previousLocation. move uses the player's drop interaction, including merge and swap. enqueue_line clicks a live owner's authored manual line, or its current Default when lineUid is omitted. It admits queue intent only; tick later dispatches Autofill and Jobs. autofill_input schedules material delivery for one zero-based input index without enqueuing a Job. withdraw_input returns one buffered item by default, or all with amount=all, and clears pending work for that line. clear_queue removes pending requests for an owner, optionally narrowed by lineUid and/or requestId, without cancelling active Jobs. cancel_job cancels only the exact active jobId for its owner and does not refund consumed material. line_status reads active Job IDs and captured work times, committed material counts, pending request IDs, and separate input coverage for a new start without advancing time. One tick accepts up to 600000 ms in whole 100 ms steps. board returns an ASCII snapshot; runtime returns full diagnostic data in steps[].result and data.itemId focuses one live instance. instances returns compact live instances without hydrated definitions, optionally filtered by data.itemIds, itemUid and current Board space; missing requested identities are reported in missingItemIds. screenshot waits for artwork loading and finite state-change feedback (merge travel, artwork crossfade and Board transitions), then captures the full visible Editor Board canvas after a rendered frame, without surrounding Editor UI or cropping; the Board page opens automatically before execution and must stay visible for capture. Hover and recurring pulses do not block capture. The step fails if the scene or artwork is unavailable or capture does not finish within 15 seconds. Up to four screenshot steps return image/png blocks paired by command ID and public URLs, so multiple screenshots can make the response large. Writes through other authoring tools refresh the Board and reset its runtime, though Manual mode stays selected. On the first failed step, earlier steps remain committed and later steps are skipped. The response sets isError for execution or screenshot publication failure and includes structuredContent with overall status, executionStatus, ordered steps (id, type, status, typed result for success and error for failed/skipped steps), and screenshotPublicationErrors. Successful step results are captured at that step, before later commands can mutate or reset the runtime. Read spawn_item.result.itemId and enqueue_line.result.requestId directly for subsequent commands; move.result is the exact move/swap/merge/ignored outcome. Other mutations return concrete counts or identities. A failed step may have applied effects before failing; read a snapshot before retrying. Request failures include failure with code, message, optional native requestId and cancellation (not_requested | requested | confirmed). executionStatus is not_started when admission prevented execution, or unknown when settlement cannot be confirmed; both have empty steps and do not invent committed or skipped steps. Native requests time out after 120 seconds. A requested cancellation does not confirm renderer shutdown. Read schema ${JSON.stringify(resolveSchemaId(BoardCommandRequestFailureSchema))} for request failures and schema ${JSON.stringify(resolveSchemaId(BoardCommandStepSchema))} through schema_json for the exact result variants.`,
						inputSchema: BoardCommandSchema,
					},
					async (input) => {
						let dispatched = false;
						try {
							const { projectId, result } = await runPromiseFn(
								Effect.gen(function* () {
									const project = yield* readProjectFx();
									const commands = BoardCommandSchema.parse(input).commands;
									dispatched = true;
									return {
										projectId: project.projectId,
										result: yield* boardCommandFx(project.projectId, commands),
									};
								}),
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
								result.status === "failed" || screenshotPublicationErrors.length > 0
									? "failed"
									: "success";
							const failure = "failure" in result ? result.failure : undefined;
							const executionStatus = failure?.executionStatus ?? result.status;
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
										text: `Result status: failed\n\nBoard execution status: ${failure.executionStatus}\n\nEditor operation failed: ${failure.message}`,
									},
								],
							};
						}
					},
				);
				server.registerTool(
					"board_snapshot",
					{
						annotations: EditorToolAnnotations.readOnly,
						description:
							"Read the current ephemeral Editor Board or an explicit numeric Space without advancing time. An active Space returns the complete ASCII grid, zero-based coordinates, and an exact item-instance legend. A Space named by the project but not yet created and a Space absent from both project and runtime return distinct messages. The Board refreshes after authoring writes through other tools.",
						inputSchema: BoardSnapshotInputSchema,
					},
					async (input) =>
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
						),
				);
				server.registerTool(
					"runtime_snapshot",
					{
						annotations: EditorToolAnnotations.readOnly,
						description:
							"Read an untruncated snapshot of the canonical ephemeral Board runtime without advancing time. Without itemId, returns every runtime field, full live item data, jobs, job queue, and selections as formatted JSON. With a live item instance ID, returns that item's full state, owned input and inventory items, jobs and job materials, queued work, inbound deliveries, and containing owner or job. Full output can be enormous. The Board refreshes after authoring writes through other tools.",
						inputSchema: RuntimeSnapshotInputSchema,
					},
					async (input) =>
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
												step?.status !== "success" ||
												step.type !== "runtime"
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
												`${heading}\n${JSON.stringify(step.result, null, 2)}`,
											);
										}),
									),
								),
							),
						),
				);
				server.registerTool(
					"runtime_instances_json",
					{
						annotations: EditorToolAnnotations.readOnly,
						description:
							"Read compact live Board runtime instances without advancing time or repeating hydrated Item definitions. Returns one JSON document with instances (itemId, itemUid, title, actual location, effective remainingUnits, remainingDurationMs, termination) and missingItemIds. Intersects optional itemIds, itemUid and space filters. Space selects only current Board locations, excluding held, delivery and terminal instances. Missing IDs mean absent from the runtime, not excluded by other filters. Null Units means no Units capability; null duration means no Lifetime schedule; termination describes a reached boundary, including owners draining work. Omitted filters read all live instances. Automatically opens the current project’s Board under the same draft/navigation policy as board_command. Use an instances batch step for a snapshot between mutations; use runtime_snapshot for full diagnostic state.",
						// A tool-root resource ID must not change fragment scope inside the batch schema.
						inputSchema: z.object(RuntimeInstancesInputSchema.shape).strict().meta({
							$id: "urn:serakki:schema:mcp:runtime-instances-json-input",
							title: "Compact live Runtime instance input",
							description:
								"Intersect optional exact live identities, Item UID and current Board Space filters.",
						}),
					},
					async (input) =>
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
												step?.status !== "success" ||
												step.type !== "instances"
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
												JSON.stringify(step.result, null, 2),
											);
										}),
									),
								),
							),
						),
				);
				server.registerTool(
					"line_status",
					{
						annotations: EditorToolAnnotations.readOnly,
						description:
							"Read one live Board owner's production without advancing time. Separates active Jobs with captured duration and remaining work time plus committed material counts, pending request IDs, and current input and Autofill coverage for a new start. Includes exact owner/line identities, manual-line visibility and enablement, effective Default, zero-based input indexes, and queue capacity. A pending request has not committed material; missing inputs for a new start do not describe an active Job. Use runtime_snapshot for exact committed material identities. This is a snapshot; mutation commands recheck the live runtime. Authoring writes through other tools refresh the Board.",
						inputSchema: LineStatusInputSchema,
					},
					async (input) =>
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
										Effect.map((result) => result.text),
									),
								),
							),
						),
				);
				server.registerTool(
					"knowledge",
					{
						annotations: EditorToolAnnotations.readOnly,
						description:
							"Read the Serakki handbook before non-trivial authoring. Omit arguments for the overview, select topic authoring/gameplay/patterns/board for a complete topic, or pass excerpts [{topic,startLine,endLine}] for up to 12 exact ranges across any topics. Lines are 1-based, both bounds inclusive. Choose topic or excerpts, not both. Overlapping ranges merge; topics follow first-request order and ranges are ascending within each topic. Each excerpt is labelled and line-numbered. Invalid bounds or combined output over 32 KiB fail without partial content. Use knowledge_search to find section ranges first. Addresses belong to the handbook bundled with this running server; repeat discovery after a new build. Schemas remain authoritative. Available without an open project.",
						inputSchema: KnowledgeInputSchema,
					},
					async (input) => runToolFn(knowledge.readFx(input)),
				);
				server.registerTool(
					"knowledge_search",
					{
						annotations: EditorToolAnnotations.readOnly,
						description:
							"Find relevant handbook sections across every knowledge topic by 1–6 alternative fuzzy queries. Uses Editor exact-first fuzzy search on headings, Hint terms and content; short English phrases work best. Queries run independently and results interleave by rank, without duplicate sections; repeated queries are ignored. Returns a bounded discovery overview: topic, heading path, exact 1-based inclusive start/end lines, matched query numbers and short source preview. Limit defaults to 6 (max 12); output is capped at 8 KiB and omitted matches are explicit. Fetch selected ranges together through knowledge({excerpts:[{topic,startLine,endLine}]}). Fuzzy matching is lexical, not semantic translation. Available without an open project.",
						inputSchema: KnowledgeSearchInputSchema,
					},
					async (input) => runToolFn(knowledge.searchFx(input)),
				);
				server.registerTool(
					"schema",
					{
						annotations: EditorToolAnnotations.readOnly,
						description:
							"Read a concise text overview of one registered JSON Schema. Uses the same id, RFC 6901 pointer and resolveDepth (0–2) as schema_json: select before expanding references, without following $ref during lookup. Shows fields, local required/optional labels, defaults, constraints and conditional branches; annotations and unrecognized keywords retain their literal JSON. Field labels reflect only that object's required list; combinations and conditions can add requirements. A selected fragment omits parent constraints. Reference IDs remain complete for subsequent reads. Both the resolved source JSON and text response are limited to 64 KiB; select a smaller fragment or lower resolveDepth on overflow. Use schema_json for the exact JSON document. No open project is required.",
						inputSchema: SchemaJsonInputSchema,
					},
					async ({ id, resolveDepth, pointer }) =>
						runToolFn(
							readSchemaDetailTextFx(schemas, id, resolveDepth, pointer, "text"),
						),
				);
				server.registerTool(
					"schema_json",
					{
						annotations: EditorToolAnnotations.readOnly,
						description:
							"Read one JSON Schema by its exact case-sensitive Zod registry ID. Optional pointer is an RFC 6901 JSON Pointer into the original document: /properties/input/items selects the input element schema; omitted or empty selects the whole document. Selection happens before expansion, does not follow $ref, and rejects invalid or missing paths. Returns only the selected JSON value, without parent constraints; a fragment does not describe complete document admission. Optional resolveDepth (integer 0–2, default 0) expands that many registered $ref edges within the selection, independently in each branch. Cycles, unknown references and references at the depth limit remain as $ref. Local fragment references in selected or embedded schemas retain their original resource ID; annotation data remains literal. Responses are limited to 64 KiB of UTF-8 JSON, including expansion. If the limit is exceeded, select a smaller fragment, request a lower resolveDepth or read remaining $ref IDs separately. This tool does not require an open project.",
						inputSchema: SchemaJsonInputSchema,
					},
					async ({ id, resolveDepth, pointer }) =>
						runToolFn(readSchemaDetailTextFx(schemas, id, resolveDepth, pointer)),
				);
				{
					const schemaId = resolveSchemaId(CreateItemInputSchema);
					server.registerTool(
						"create_item",
						{
							annotations: EditorToolAnnotations.create,
							description: `Create and persist one item in the open project with generated item and line UIDs. Supplied lines omit uid. At most one manual Line may be authored Default; multiple Defaults reject the entire Item. Pass input as a serialized JSON object matching schema ${JSON.stringify(schemaId)}; retrieve it and each returned $ref through schema_json. Omitted fields use the same defaults as a new item form in the Editor UI.`,
							inputSchema: JsonToolInputSchema,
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
					const schemaId = resolveSchemaId(EditItemInputSchema);
					server.registerTool(
						"edit_item",
						{
							annotations: EditorToolAnnotations.replace,
							description: `Patch one existing item. Pass input as a serialized JSON object matching schema ${JSON.stringify(schemaId)}; retrieve it and each returned $ref through schema_json. Supplied top-level fields replace their complete values, omitted fields remain unchanged, and null clears optional fields. Before replacing a structured field such as artwork, units, merge, lines, outcome, or nested rolls, read item_json and copy its revision into this request.`,
							inputSchema: JsonToolInputSchema,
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
				const lineTools = [
					{
						name: "create_item_line",
						annotations: EditorToolAnnotations.guardedCreate,
						schema: CreateItemLineInputSchema,
						description:
							"Append one complete production line without resending the item's other lines. Read item_detail or item_lines first and copy its project revision. Supply the complete line according to the input schema. A fresh immutable UID is generated; omit uid in the authoring value. Creating a manual Default Line atomically disables any previous authored Default Line on the same Item; the response names affected UIDs.",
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
						annotations: EditorToolAnnotations.guardedReplace,
						schema: ReplaceItemLineInputSchema,
						description:
							"Replace one existing production line without resending the item's other lines. Read item_line_json first and copy its revision. Supply the complete line according to the input schema; omitted optional values are removed, and the target line UID is retained. Omit uid in the authoring value. Its position is preserved. A replacement that would leave two authored Default Lines is rejected; use edit_item_lines to transfer Default atomically.",
						decodeFx: (input: string) =>
							parseToolInputJsonFx(input, ReplaceItemLineInputSchema).pipe(
								Effect.map((decoded) => ({
									...decoded,
									operation: "replace" as const,
								})),
							),
					},
					{
						name: "delete_item_line",
						annotations: EditorToolAnnotations.guardedReplace,
						schema: DeleteItemLineInputSchema,
						description:
							"Delete exactly one production line. Read item_line_json first and copy its revision. Missing line UIDs are rejected; all other item values and line order are preserved.",
						decodeFx: (input: string) =>
							parseToolInputJsonFx(input, DeleteItemLineInputSchema).pipe(
								Effect.map((decoded) => ({
									...decoded,
									operation: "delete" as const,
								})),
							),
					},
				];
				for (const { name, schema, description, annotations, decodeFx } of lineTools) {
					server.registerTool(
						name,
						{
							annotations,
							description: `${description} Pass input as a serialized JSON object matching schema ${JSON.stringify(resolveSchemaId(schema))}; retrieve it and each returned $ref through schema_json.`,
							inputSchema: JsonToolInputSchema,
						},
						async ({ input }) => {
							const commandFx: Effect.Effect<mutateItemLineFx.Command, unknown> =
								decodeFx(input);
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
						annotations: EditorToolAnnotations.guardedReplace,
						description: `Apply 1–20 create, replace or delete line operations across items with one project revision. Each item/line pair may appear once. Create appends a line with a generated UID; supplied create/replace line objects omit uid. Replace preserves position and the addressed line UID; delete removes exactly one line. Complete replacements use the same schema as replace_item_line. The completed Item may have at most one authored Default Line; transfer Default between Lines by explicitly clearing one and setting another in either operation order. All operations and resulting items are validated before one best-effort repository commit; invalid input or stale revision writes nothing. Returns a new revision and an operation summary. Pass input as serialized JSON matching schema ${JSON.stringify(resolveSchemaId(EditItemLinesInputSchema))}; retrieve it and each $ref through schema_json.`,
						inputSchema: JsonToolInputSchema,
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
								return [
									`Edited ${decoded.operations.length} item lines.`,
									`Revision: ${commit.revision}`,
									...operations.map(
										(operation, index) =>
											`${index + 1}. ${operation.operation}: ${operation.itemUid} / ${operation.operation === "create" ? operation.line.uid : operation.lineUid}`,
									),
								].join("\n");
							}),
						),
				);

				server.registerTool(
					"item_line_order",
					{
						annotations: EditorToolAnnotations.guardedReplace,
						description:
							"Reorder an item's existing production lines. Supply every line UID exactly once in the desired order and the revision from item_json or items_json. Missing, unknown or duplicate IDs are rejected without changing the project. Only order changes; line values and all other item fields are preserved.",
						inputSchema: ItemLineOrderInputSchema,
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
								return [
									"Reordered item lines.",
									`Item UID: ${input.itemUid}`,
									`Line UIDs: ${input.lineUids.join(", ")}`,
									`Revision: ${commit.revision}`,
								].join("\n");
							}),
						),
				);

				registerGameplayDesignToolsFn({
					notifyProjectChangedFn,
					readProjectFx,
					repository,
					runToolFn,
					server,
				});
				registerTemplateToolsFn({
					notifyProjectChangedFn,
					readProjectFx,
					repository,
					runToolFn,
					server,
				});
				server.registerTool(
					"project",
					{
						annotations: EditorToolAnnotations.readOnly,
						description:
							"Summarize the project currently open in Serakki, including its identity, version, layouts, and collection sizes.",
						inputSchema: ProjectInputSchema,
					},
					async () => runToolFn(readProjectFx().pipe(Effect.map(readProjectTextFn))),
				);
				server.registerTool(
					"item_collection",
					{
						annotations: EditorToolAnnotations.readOnly,
						description:
							"List one page of items with collection metadata, title, ID, optional description, optionally filtered by the editor's fuzzy search.",
						inputSchema: ItemCollectionInputSchema,
					},
					async (input) =>
						runToolFn(
							readProjectFx().pipe(
								Effect.map((project) => readItemCollectionTextFn(project, input)),
							),
						),
				);
				server.registerTool(
					"artwork_collection",
					{
						annotations: EditorToolAnnotations.readOnly,
						description:
							"List one page of Artwork with the Editor Artwork library's usage filter and fuzzy search. Each result contains its semantic type and exact ID.",
						inputSchema: ArtworkCollectionInputSchema,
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
						annotations: EditorToolAnnotations.guardedReplace,
						description:
							"Change the display title of one existing Artwork resource in the open project. Pass artworkId from artwork_collection, a non-empty title and the latest project revision from project or artwork_collection. Trims surrounding whitespace and writes only canonical resource metadata; preserves the UID, image bytes and all references. Rejects missing or non-Artwork resources and stale revisions. Returns the Artwork UID, saved title and new project revision. This authoring write refreshes the Editor and resets an existing Board runtime like other project writes.",
						inputSchema: RenameArtworkInputSchema,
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
							...EditorToolAnnotations.create,
							openWorldHint: true,
						},
						description:
							"Import one ChatGPT-provided square image as a new Artwork resource in the currently open Editor project. Pass the top-level file object supplied by ChatGPT and the latest project revision. The file's temporary public HTTPS download URL is fetched once, then the normal Editor importer checks square dimensions and assigns a fresh Artwork UID; the original filename becomes its title. Inputs are converted once to lossless AVIF; AVIF filenames preserve their source bytes. Returns the UID and new revision. This creates a resource but does not assign it to an Item.",
						inputSchema: ArtworkImportInputSchema,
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
								const imported = yield* importEditorRemoteArtworkFx({
									input,
									downloadBytesFx: (url) =>
										downloadEditorArtworkFileFx(url, writeDownloadDiagnosticFx),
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
						annotations: EditorToolAnnotations.readOnly,
						description:
							"See one exact Artwork image from artwork_collection. Returns a real image/png content block, bounded to 512 x 512 px, plus a direct browser-download URL for clients that cannot display MCP images. The HTTP image URL is open without OAuth while this MCP listener runs and always resolves against the currently open Editor project. Large source Artwork is never sent unchanged.",
						inputSchema: ArtworkPreviewInputSchema,
					},
					async ({ artworkId }) => {
						try {
							const preview = await runPromiseFn(
								Effect.gen(function* () {
									const project = yield* readProjectFx();
									return yield* readPreviewFx(project.projectId, artworkId);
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
										text: `Editor operation failed: ${errorTextFn(cause)}`,
									},
								],
							};
						}
					},
				);
				server.registerTool(
					"artwork_atlas",
					{
						annotations: EditorToolAnnotations.readOnly,
						description:
							"See 1–9 exact Artwork images in input order on a transparent grid of at most 3 columns. Each cell is 256 x 256 px with a visible outline; smaller sources are not enlarged. Set showArtworkId on individual cells to burn their exact IDs into the image. Returns an image/png block and a public browser-download URL that resolves against the currently open Editor project while this MCP listener runs. The response includes full IDs in a legend. More images or labels make the response larger.",
						inputSchema: ArtworkAtlasInputSchema,
					},
					async ({ artworks }) => {
						try {
							const atlas = await runPromiseFn(
								Effect.gen(function* () {
									const project = yield* readProjectFx();
									return yield* readAtlasFx(project.projectId, artworks);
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
										text: `Editor operation failed: ${errorTextFn(cause)}`,
									},
								],
							};
						}
					},
				);
				registerNoteToolsFn({
					notifyProjectChangedFn,
					readProjectFx,
					repository,
					runToolFn,
					server,
				});
				server.registerTool(
					"item_detail",
					{
						annotations: EditorToolAnnotations.readOnly,
						description:
							"Read the project revision and simplified identity, UI mode, and storage detail of one item in the open project. Use this lightweight revision before create_item_line.",
						inputSchema: ItemDetailInputSchema,
					},
					async ({ itemUid }) =>
						runToolFn(
							readProjectFx().pipe(
								Effect.flatMap((project) => readItemDetailTextFx(project, itemUid)),
							),
						),
				);
				server.registerTool(
					"item_json",
					{
						annotations: EditorToolAnnotations.readOnly,
						description:
							"Read the complete canonical JSON configuration of one item and its project revision. Use this before replacing structured fields through edit_item, preserve every unchanged nested value, and copy revision into the write request. Use item_line_json for one production line.",
						inputSchema: ItemJsonInputSchema,
					},
					async ({ itemUid }) =>
						runToolFn(
							readProjectFx().pipe(
								Effect.flatMap((project) => readItemJsonFx(project, itemUid)),
							),
						),
				);
				server.registerTool(
					"items_json",
					{
						description:
							"Read complete canonical JSON configurations for up to 50 unique item UIDs from one project snapshot. Returns revision, items in first-request order, and missingItemUids. Duplicate IDs appear once. Copy revision into subsequent write requests.",
						inputSchema: ItemsJsonInputSchema,
						annotations: EditorToolAnnotations.readOnly,
					},
					async ({ itemUids }) =>
						runToolFn(
							readProjectFx().pipe(
								Effect.map((project) => readItemsJsonFn(project, itemUids)),
							),
						),
				);
				server.registerTool(
					"item_lines",
					{
						description:
							"Read a compact text list of an item's lines in authored order with the project revision. Includes UID, title, trigger, terminationCause for item-termination lines, default, weight, show and enable; these are authored values, not evaluated gameplay availability. Use item_lines_json to fetch selected complete lines.",
						inputSchema: ItemLinesInputSchema,
						annotations: EditorToolAnnotations.readOnly,
					},
					async ({ itemUid }) =>
						runToolFn(
							readProjectFx().pipe(
								Effect.flatMap((project) => readItemLinesTextFx(project, itemUid)),
							),
						),
				);
				server.registerTool(
					"item_lines_json",
					{
						description:
							"Read complete canonical JSON configurations for up to 50 unique item and line pairs from one snapshot. Returns revision, lines in first-request order, and issues with item-not-found or line-not-found reasons. Duplicate pairs appear once. Copy revision into subsequent write requests.",
						inputSchema: ItemLinesJsonInputSchema,
						annotations: EditorToolAnnotations.readOnly,
					},
					async ({ lines }) =>
						runToolFn(
							readProjectFx().pipe(
								Effect.map((project) => readItemLinesJsonFn(project, lines)),
							),
						),
				);
				server.registerTool(
					"item_line_json",
					{
						annotations: EditorToolAnnotations.readOnly,
						description:
							"Read the complete canonical JSON configuration of one production line and its project revision. Use this immediately before replace_item_line and copy the revision and every unchanged authoring value into the replacement request, omitting the immutable uid from the line object.",
						inputSchema: ItemLineJsonInputSchema,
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
				registerGraphToolsFn({
					server,
					readGraphFx,
					runToolFn,
				});
				return server;
			};
			return {
				create: ({ requestInfo }: { readonly requestInfo?: Request }) =>
					createServerFn(readPreviewOriginFn(requestInfo)),
			} as const;
		}),
);
