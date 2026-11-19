import { IdKeySchema } from "~/game-value/schema/IdKeySchema";
import { OpaqueIdSchema } from "~/game-value/schema/OpaqueIdSchema";
import { readAuthoringTextResultFn } from "~studio/authoring-mcp/fn/readAuthoringTextResultFn";
import {
	type CallToolResult,
	ResourceNotFoundError,
	ResourceTemplate,
} from "@modelcontextprotocol/server";
import { readStaleProjectReadResultFn } from "~studio/authoring-mcp/fn/readStaleProjectReadResultFn";
import { ProjectDetailTokenSchema } from "~studio/authoring-mcp/schema/ProjectDetailTokenSchema";
import { readStaleCollectionPageResultFn } from "~studio/authoring-mcp/fn/readStaleCollectionPageResultFn";
import { CollectionPageTokenSchema } from "~studio/authoring-mcp/schema/CollectionPageTokenSchema";
import { formatMcpToolCallFn } from "~studio/authoring-mcp/fn/formatMcpToolCallFn";
import type { ProjectPayloadSchema } from "~studio/project-authoring/schema/ProjectPayloadSchema";
import { createCatalogInputSchemaFx } from "~studio/authoring-mcp/fx/createCatalogInputSchemaFx";
import { StudioToolAnnotations } from "~studio/authoring-mcp/constant/StudioToolAnnotations";
import { readCollectionPageCallsFn } from "~studio/authoring-mcp/fn/readCollectionPageCallsFn";
import { readCollectionPageResultFn } from "~studio/authoring-mcp/fn/readCollectionPageResultFn";
import { readSingleLineValueFn } from "~/game-config-diagnostic/fn/readSingleLineValueFn";
import { Effect } from "effect";
import { z } from "zod";

import type { StudioMcpConfigTools } from "~studio/authoring-mcp/type/StudioMcpConfigTools";
import type { ProjectRepository } from "~studio/project-authoring/service/ProjectRepository";

import { NoteContentSchema } from "~studio/project-note/schema/NoteContentSchema";
import { NoteSchema } from "~studio/project-note/schema/NoteSchema";
import { IdSchema } from "~/game-value/schema/IdSchema";
import { notifyProjectChangedFx } from "~studio/authoring-mcp/fx/notifyProjectChangedFx";
import { createFuzzySearchFn } from "~/fuzzy-search/fn/createFuzzySearchFn";

const NoteCollectionInputSchema = z
	.object({
		token: CollectionPageTokenSchema,
		page: z.number().int().min(1).default(1).describe("One-based page number."),
		limit: z
			.number()
			.int()
			.min(1)
			.max(100)
			.default(25)
			.describe("Maximum notes per page; defaults to 25 and is capped at 100."),
		itemUid: IdSchema.optional().describe("Only notes linked to this immutable item UID."),
		resourceUid: IdSchema.optional().describe(
			"Only notes linked to this resource ID; all supplied filters must match.",
		),
		query: z
			.string()
			.optional()
			.describe("Optional fuzzy search across complete note content."),
	})
	.strict()
	.meta({
		$id: "urn:serakki:schema:mcp:note-collection-input",
		title: "Note collection tool input",
		description:
			"Item and resource filtering, pagination and full-content search for the project note collection.",
	});

const NoteDetailInputSchema = z
	.object({
		token: ProjectDetailTokenSchema,
		collection: NoteCollectionInputSchema.pick({
			query: true,
			limit: true,
			itemUid: true,
			resourceUid: true,
		})
			.optional()
			.describe("Original collection filters and limit for a stale Read restart."),
		noteId: IdSchema.describe("The exact note ID returned by note_collection or create_note."),
		format: z
			.enum([
				"text",
				"json",
			])
			.default("text"),
	})
	.strict()
	.meta({
		$id: "urn:serakki:schema:mcp:note-detail-input",
		title: "Note detail tool input",
		description: "The identity of the complete project note to read.",
	});

const CreateNoteInputSchema = z
	.object({
		token: OpaqueIdSchema.describe(
			"The token from a current project read or successful authoring receipt.",
		),
		content: NoteContentSchema.describe("The complete Markdown note content."),
		itemUids: NoteSchema.shape.itemUids.describe(
			"Complete unique list of existing immutable item UIDs; use [] for no item links.",
		),
		resourceUids: NoteSchema.shape.resourceUids.describe(
			"Complete unique list of existing resource IDs; use [] for no resource links.",
		),
	})
	.strict()
	.meta({
		$id: "urn:serakki:schema:mcp:create-note-input",
		title: "Create note tool input",
		description: "The complete content, item and resource relationships of a new project note.",
	});

const noteMutationSchema = z
	.object({
		noteId: IdSchema.describe("The exact note ID returned by note_collection."),
		token: OpaqueIdSchema.describe(
			"The token from note_detail, note_collection, or a successful authoring receipt.",
		),
	})
	.strict();

const EditNoteInputSchema = noteMutationSchema
	.extend({
		content: NoteContentSchema.describe("The complete replacement Markdown content."),
		itemUids: NoteSchema.shape.itemUids.describe(
			"Complete replacement list of immutable item UIDs; omitting a previous UID unlinks it.",
		),
		resourceUids: NoteSchema.shape.resourceUids.describe(
			"Complete replacement list of resource IDs; omitting a previous ID unlinks it.",
		),
	})
	.strict()
	.meta({
		$id: "urn:serakki:schema:mcp:edit-note-input",
		title: "Edit note tool input",
		description: "A freshness-guarded complete project note replacement.",
	});

const DeleteNoteInputSchema = noteMutationSchema.meta({
	$id: "urn:serakki:schema:mcp:delete-note-input",
	title: "Delete note tool input",
	description: "A freshness-guarded project note deletion.",
});

type NoteCollectionInputSchema = typeof NoteCollectionInputSchema;
namespace NoteCollectionInputSchema {
	export type Type = z.output<NoteCollectionInputSchema>;
}

const noteResourceRoot = "serakki://notes";
const noteResourceMimeType = "text/markdown";
const itemResourceRoot = "serakki://items";
const itemResourceMimeType = "application/json";

// Preserve exact IDs, including JSON-escaped characters, in non-normalizing path segments.
const encodeProjectResourceIdFn = (id: string) =>
	encodeURIComponent(JSON.stringify(id).slice(1, -1));
const readNoteResourceUriFn = (projectId: string, noteId: number) =>
	`${noteResourceRoot}/p-${encodeProjectResourceIdFn(projectId)}/n-${noteId}`;
const readItemResourceUriFn = (projectId: string, itemUid: number) =>
	`${itemResourceRoot}/p-${encodeProjectResourceIdFn(projectId)}/i-${itemUid}`;

const readNoteResourceTextFn = (note: NoteSchema.Type) =>
	note.itemUids.length === 0
		? note.content
		: [
				"**Linked Items**",
				"",
				...note.itemUids.map((uid) => `- <${readItemResourceUriFn(note.projectId, uid)}>`),
				"",
				note.content,
			].join("\n");

const readExcerptFn = (content: string) => {
	const normalized = content.replaceAll(/[\s\u001c-\u001e\u0085]+/gu, " ").trim();
	const characters = [
		...normalized,
	];
	return characters.length <= 240 ? normalized : `${characters.slice(0, 240).join("")}…`;
};

const readNoteProjectHeaderFn = (project: ProjectPayloadSchema.Type) =>
	`Project: ${readSingleLineValueFn(project.config.meta.title)} [${readSingleLineValueFn(project.projectId)}]`;

const readNoteLinksFn = (note: NoteSchema.Type, project: ProjectPayloadSchema.Type) => [
	...note.itemUids.map((uid) => {
		const item = project.config.itemById.get(uid);
		return `Item: ${readSingleLineValueFn(item?.title ?? "Missing item")} [${readSingleLineValueFn(uid)}]`;
	}),
	...note.resourceUids.map((uid) => {
		const resource = project.resources.find((candidate) => candidate.uid === uid);
		const id = readSingleLineValueFn(uid);
		return resource === undefined
			? `Resource: Missing resource [${id}]`
			: `Resource: ${readSingleLineValueFn(resource.title ?? resource.type)} [${id}] (${resource.type})`;
	}),
];

const readNoteDetailTextFn = (
	note: NoteSchema.Type,
	project: ProjectPayloadSchema.Type,
	token: string,
) =>
	[
		`Note ID: ${readSingleLineValueFn(note.noteId)}`,
		readNoteProjectHeaderFn(project),
		`Token: ${token}`,
		`Created: ${new Date(note.createdAtMs).toISOString()}`,
		`Updated: ${new Date(note.updatedAtMs).toISOString()}`,
		...readNoteLinksFn(note, project),
		"",
		"Content:",
		note.content,
	].join("\n");

const readNoteCollectionResultFn = (
	notes: ReadonlyArray<NoteSchema.Type>,
	input: NoteCollectionInputSchema.Type,
	project: ProjectPayloadSchema.Type,
	token: string,
) => {
	const stale = readStaleCollectionPageResultFn("note_collection", input, token);
	if (stale !== undefined) return stale;
	const query = input.query?.trim() ?? "";
	const linkedNotes = notes.filter(
		(note) =>
			(input.itemUid === undefined || note.itemUids.includes(input.itemUid)) &&
			(input.resourceUid === undefined || note.resourceUids.includes(input.resourceUid)),
	);
	const matches =
		query === ""
			? linkedNotes
			: createFuzzySearchFn({
					candidates: linkedNotes.map((note) => ({
						value: note,
						terms: [
							note.content,
						],
					})),
				})(query);
	const totalPages = Math.ceil(matches.length / input.limit);
	const pageNotes = matches.slice((input.page - 1) * input.limit, input.page * input.limit);
	const { calls: navigation, pageLines } = readCollectionPageCallsFn(
		"note_collection",
		input,
		token,
		totalPages,
	);
	const rows = pageNotes.map((note) => ({
		note,
		excerpt: readExcerptFn(note.content),
		resourceUri: readNoteResourceUriFn(project.projectId, note.noteId),
		read: {
			name: "note_detail",
			arguments: {
				token,
				collection: {
					query: input.query?.trim(),
					limit: input.limit,
					itemUid: input.itemUid,
					resourceUid: input.resourceUid,
				},
				noteId: note.noteId,
				format: "text",
			},
		},
	}));
	const text = [
		readNoteProjectHeaderFn(project),
		`Token: ${token}`,
		`Project notes: ${notes.length}`,
		`Matched notes: ${matches.length}`,
		`Page: ${input.page} of ${totalPages}; limit: ${input.limit}; returned: ${pageNotes.length}`,
		...pageLines,
		"",
		...rows.map(({ note, read, excerpt, resourceUri }) =>
			[
				`- ${excerpt}`,
				`  Note ID: ${readSingleLineValueFn(note.noteId)}`,
				`  Markdown resource: ${resourceUri}`,
				`  Read: ${formatMcpToolCallFn(read)}`,
				`  Updated: ${new Date(note.updatedAtMs).toISOString()}`,
				...readNoteLinksFn(note, project).map((link) => `  ${link}`),
			].join("\n"),
		),
	].join("\n");
	return readCollectionPageResultFn(
		text,
		token,
		navigation,
		rows.map(
			({ note: { noteId, updatedAtMs, itemUids, resourceUids }, excerpt, resourceUri }) => ({
				noteId,
				excerpt,
				resourceUri,
				updatedAtMs,
				itemUids,
				resourceUids,
			}),
		),
		rows.map(({ read }) => read),
	);
};

const readNoteFx = Effect.fn("readMcpNoteFx")(function* (
	notes: ReadonlyArray<NoteSchema.Type>,
	noteId: number,
) {
	const note = notes.find((candidate) => candidate.noteId === noteId);
	if (note === undefined)
		return yield* Effect.fail(
			new Error(`Note ${readSingleLineValueFn(noteId)} does not exist in the open project.`),
		);
	return note;
});

const describeNoteMutationFn = (action: "created" | "updated", note: NoteSchema.Type) =>
	[
		`Note ${action}`,
		`ID: ${note.noteId}`,
		`Created at ms: ${note.createdAtMs}`,
		`Updated at ms: ${note.updatedAtMs}`,
	].join("\n");

/** Registers project-scoped note discovery and freshness-guarded mutation tools. */
// Schema preparation must not split the previously synchronous registration segment.
export const registerNoteToolsFx = Effect.fn("registerNoteToolsFx")(function* ({
	notifyProjectChangedFn,
	readNotesFx,
	repository,
	readProjectContextFn,
	readProjectContextEpochFn,
	runPromiseFn,
	writeProjectFx,
	runToolFn,
	server,
}: Pick<
	StudioMcpConfigTools,
	| "notifyProjectChangedFn"
	| "readNotesFx"
	| "repository"
	| "writeProjectFx"
	| "runToolFn"
	| "server"
> & {
	readonly readProjectContextFn: () => string | undefined;
	readonly readProjectContextEpochFn: () => number;
	readonly runPromiseFn: <Value, Error>(
		effect: Effect.Effect<Value, Error, ProjectRepository>,
		signal?: AbortSignal,
	) => Promise<Value>;
}) {
	const readOpenNotesFx = () =>
		Effect.gen(function* () {
			const projectId = readProjectContextFn();
			if (projectId === undefined) return undefined;
			// The Note list fails when the accepted project disappeared. Static resources still list.
			const notes = yield* repository
				.listNotesFx(projectId)
				.pipe(Effect.catch(() => Effect.succeed(undefined)));
			if (notes === undefined || projectId !== readProjectContextFn()) return undefined;
			return {
				projectId,
				notes,
			};
		});
	server.registerResource(
		"project-note",
		new ResourceTemplate(`${noteResourceRoot}/p-{projectId}/n-{noteId}`, {
			list: async (context) => {
				const snapshot = await runPromiseFn(readOpenNotesFx(), context.mcpReq.signal);
				if (snapshot === undefined || snapshot.projectId !== readProjectContextFn())
					return {
						resources: [],
					};
				return {
					resources: snapshot.notes.map(({ noteId }) => ({
						name: String(noteId),
						uri: readNoteResourceUriFn(snapshot.projectId, noteId),
					})),
				};
			},
		}),
		{
			mimeType: noteResourceMimeType,
		},
		async (uri, { projectId }, context) => {
			const snapshot = await runPromiseFn(readOpenNotesFx(), context.mcpReq.signal);
			if (
				snapshot === undefined ||
				snapshot.projectId !== readProjectContextFn() ||
				encodeProjectResourceIdFn(snapshot.projectId) !== projectId
			)
				throw new ResourceNotFoundError(uri.href);
			const note = snapshot.notes.find(
				({ noteId }) => readNoteResourceUriFn(snapshot.projectId, noteId) === uri.href,
			);
			if (note === undefined) throw new ResourceNotFoundError(uri.href);
			return {
				contents: [
					{
						uri: uri.href,
						mimeType: noteResourceMimeType,
						text: readNoteResourceTextFn(note),
					},
				],
			};
		},
	);
	server.registerResource(
		"project-item",
		new ResourceTemplate(`${itemResourceRoot}/p-{projectId}/i-{itemUid}`, {
			list: undefined,
		}),
		{
			description:
				"Read the latest accepted Item and the Markdown resource URIs of Notes linked by Item UID.",
			mimeType: itemResourceMimeType,
		},
		async (uri, { projectId, itemUid }, context) => {
			const activeProjectId = readProjectContextFn();
			if (
				activeProjectId === undefined ||
				projectId !== encodeProjectResourceIdFn(activeProjectId) ||
				typeof itemUid !== "string"
			)
				throw new ResourceNotFoundError(uri.href);
			const parsedUid = IdKeySchema.safeParse(itemUid);
			if (
				!parsedUid.success ||
				uri.href !== readItemResourceUriFn(activeProjectId, parsedUid.data)
			)
				throw new ResourceNotFoundError(uri.href);
			const uid = parsedUid.data;

			const epoch = readProjectContextEpochFn();
			const snapshot = await runPromiseFn(
				readNotesFx().pipe(Effect.catch(() => Effect.succeed(undefined))),
				context.mcpReq.signal,
			);
			const item = snapshot?.project.config.itemById.get(uid);
			if (
				snapshot === undefined ||
				item === undefined ||
				snapshot.project.projectId !== activeProjectId ||
				readProjectContextEpochFn() !== epoch
			)
				throw new ResourceNotFoundError(uri.href);
			const linkedNoteUris = snapshot.notes
				.filter((note) => note.itemUids.includes(uid))
				.map(({ noteId }) => readNoteResourceUriFn(activeProjectId, noteId));
			return {
				contents: [
					{
						uri: uri.href,
						mimeType: itemResourceMimeType,
						text: JSON.stringify({
							token: snapshot.token,
							item,
							linkedNoteUris,
						}),
					},
				],
			};
		},
	);
	server.registerTool(
		"note_collection",
		{
			annotations: StudioToolAnnotations.readOnly,
			description:
				"Find project Notes by full-content search or linked Item/resource. Open the Markdown resource at matches[].resourceUri for reading or sharing a stable reference. Use structuredContent.reads for pinned Note details, timestamps and edit tokens. Use Continue for more results.",
			inputSchema: yield* createCatalogInputSchemaFx(NoteCollectionInputSchema),
		},
		async (input) =>
			runToolFn(
				readNotesFx().pipe(
					Effect.map(({ notes, project, token }) =>
						readNoteCollectionResultFn(notes, input, project, token),
					),
				),
			),
	);
	server.registerTool(
		"note_detail",
		{
			annotations: StudioToolAnnotations.readOnly,
			description:
				"Read complete Markdown, links, timestamps and the project token. Text is the default. Use format: json for {token,note} with exact itemUids and resourceUids for edit_note.",
			inputSchema: yield* createCatalogInputSchemaFx(NoteDetailInputSchema),
		},
		async ({ noteId, format, token: expectedToken, collection }) =>
			runToolFn(
				readNotesFx().pipe(
					Effect.flatMap(
						({
							notes,
							project,
							token,
						}): Effect.Effect<string | CallToolResult, Error> => {
							const stale = readStaleProjectReadResultFn(expectedToken, token, {
								name: "note_collection",
								arguments:
									collection === undefined
										? {}
										: {
												...collection,
												page: 1,
											},
							});
							if (stale !== undefined) return Effect.succeed(stale);
							return readNoteFx(notes, noteId).pipe(
								Effect.map((note) =>
									readAuthoringTextResultFn(
										format === "json"
											? JSON.stringify({
													token,
													note,
												})
											: readNoteDetailTextFn(note, project, token),
										token,
									),
								),
							);
						},
					),
				),
			),
	);
	server.registerTool(
		"create_note",
		{
			annotations: StudioToolAnnotations.guardedCreate,
			description:
				"Create a Markdown Note with Item/resource links at the current project token. Notes stay outside Games. Success returns structuredContent.noteId and structuredContent.token.",
			inputSchema: yield* createCatalogInputSchemaFx(CreateNoteInputSchema),
		},
		async ({ token, content, itemUids, resourceUids }) =>
			runToolFn(
				writeProjectFx(token, (project, repository) =>
					Effect.gen(function* () {
						const note = yield* repository.createNoteFx({
							projectId: project.projectId,
							content,
							itemUids,
							resourceUids,
						});
						yield* notifyProjectChangedFx(notifyProjectChangedFn, project.projectId);
						return {
							content: [
								{
									type: "text" as const,
									text: describeNoteMutationFn("created", note),
								},
							],
							structuredContent: {
								noteId: note.noteId,
							},
						};
					}),
				),
			),
	);
	server.registerTool(
		"edit_note",
		{
			annotations: StudioToolAnnotations.guardedReplace,
			description:
				"Replace content and both complete link lists; omitted previous UIDs unlink. Copy the token from note_detail or note_collection. Success returns the next token in structuredContent.token.",
			inputSchema: yield* createCatalogInputSchemaFx(EditNoteInputSchema),
		},
		async ({ token, content, itemUids, resourceUids, noteId }) =>
			runToolFn(
				writeProjectFx(token, (project, repository) =>
					Effect.gen(function* () {
						const notes = yield* repository.listNotesFx(project.projectId);
						const current = yield* readNoteFx(notes, noteId);
						const note = yield* repository.updateNoteFx({
							projectId: project.projectId,
							content,
							itemUids,
							resourceUids,
							expectedUpdatedAtMs: current.updatedAtMs,
							noteId,
						});
						yield* notifyProjectChangedFx(notifyProjectChangedFn, project.projectId);
						return describeNoteMutationFn("updated", note);
					}),
				),
			),
	);
	server.registerTool(
		"delete_note",
		{
			annotations: StudioToolAnnotations.guardedReplace,
			description:
				"Delete one Note using the token from note_detail or note_collection. Success returns the next token in structuredContent.token.",
			inputSchema: yield* createCatalogInputSchemaFx(DeleteNoteInputSchema),
		},
		async ({ token, noteId }) =>
			runToolFn(
				writeProjectFx(token, (project, repository) =>
					Effect.gen(function* () {
						const notes = yield* repository.listNotesFx(project.projectId);
						const current = yield* readNoteFx(notes, noteId);
						yield* repository.deleteNoteFx({
							projectId: project.projectId,
							expectedUpdatedAtMs: current.updatedAtMs,
							noteId,
						});
						yield* notifyProjectChangedFx(notifyProjectChangedFn, project.projectId);
						return `Note deleted\nID: ${noteId}`;
					}),
				),
			),
	);
}, Effect.uninterruptible);
