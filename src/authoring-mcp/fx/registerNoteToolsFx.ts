import type { ProjectPayloadSchema } from "~/project-authoring/schema/ProjectPayloadSchema";
import { createCatalogInputSchemaFx } from "~/authoring-mcp/fx/createCatalogInputSchemaFx";
import { StudioToolAnnotations } from "~/authoring-mcp/constant/StudioToolAnnotations";
import type { CallToolResult, McpServer } from "@modelcontextprotocol/server";
import { Effect } from "effect";
import { z } from "zod";

import type { ProjectRepository } from "~/project-authoring/service/ProjectRepository";

import { NoteContentSchema } from "~/project-note/schema/NoteContentSchema";
import { NoteSchema } from "~/project-note/schema/NoteSchema";
import { IdSchema } from "~/game-value/schema/IdSchema";
import { notifyProjectChangedFx } from "~/authoring-mcp/fx/notifyProjectChangedFx";
import { createFuzzySearchFn } from "~/fuzzy-search/fn/createFuzzySearchFn";

const NoteCollectionInputSchema = z
	.object({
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
		noteId: IdSchema.describe("The exact note ID returned by note_collection."),
	})
	.strict()
	.meta({
		$id: "urn:serakki:schema:mcp:note-detail-input",
		title: "Note detail tool input",
		description: "The identity of the complete project note to read.",
	});

const CreateNoteInputSchema = z
	.object({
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
		expectedUpdatedAtMs: NoteSchema.shape.updatedAtMs.describe(
			"The exact updatedAtMs returned by note_detail or note_collection.",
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

const readExcerptFn = (content: string) => {
	const normalized = content.replaceAll(/\s+/g, " ").trim();
	const characters = [
		...normalized,
	];
	return characters.length <= 240 ? normalized : `${characters.slice(0, 240).join("")}…`;
};

const readNoteLinksFn = (note: NoteSchema.Type, project: ProjectPayloadSchema.Type) => [
	...note.itemUids.map((uid) => {
		const item = project.config.itemById.get(uid);
		return `Item: ${item?.title ?? "Missing item"} [${uid}]`;
	}),
	...note.resourceUids.map((uid) => {
		const resource = project.resources.find((candidate) => candidate.uid === uid);
		return resource === undefined
			? `Resource: Missing resource [${uid}]`
			: `Resource: ${resource.title ?? resource.type} [${uid}] (${resource.type})`;
	}),
];

const readNoteDetailTextFn = (note: NoteSchema.Type, project: ProjectPayloadSchema.Type) =>
	[
		`Note ID: ${note.noteId}`,
		`Project: ${project.config.meta.title} [${project.projectId}]`,
		`Revision: ${project.revision}`,
		`Created: ${new Date(note.createdAtMs).toISOString()}`,
		`Updated: ${new Date(note.updatedAtMs).toISOString()}`,
		`Updated at ms: ${note.updatedAtMs}`,
		...readNoteLinksFn(note, project),
		"",
		"Content:",
		note.content,
	].join("\n");

const readNoteCollectionTextFn = (
	notes: ReadonlyArray<NoteSchema.Type>,
	input: NoteCollectionInputSchema.Type,
	project: ProjectPayloadSchema.Type,
) => {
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
	const hasPreviousPage = input.page > 1;
	const hasNextPage = input.page * input.limit < matches.length;
	return [
		`Project: ${project.config.meta.title} [${project.projectId}]`,
		`Revision: ${project.revision}`,
		`Project notes: ${notes.length}`,
		`Matched notes: ${matches.length}`,
		`Page: ${input.page} of ${totalPages}; limit: ${input.limit}; returned: ${pageNotes.length}`,
		...(hasPreviousPage
			? [
					`Previous page: ${input.page - 1}`,
				]
			: []),
		...(hasNextPage
			? [
					`Next page: ${input.page + 1}`,
				]
			: []),
		"",
		...pageNotes.map((note) =>
			[
				`- ${readExcerptFn(note.content)}`,
				`  Note ID: ${note.noteId}`,
				`  Updated: ${new Date(note.updatedAtMs).toISOString()}; updatedAtMs: ${note.updatedAtMs}`,
				...readNoteLinksFn(note, project).map((link) => `  ${link}`),
			].join("\n"),
		),
	].join("\n");
};

const readNoteFx = Effect.fn("readMcpNoteFx")(function* (
	repository: ProjectRepository.Service,
	projectId: string,
	noteId: string,
) {
	const notes = yield* repository.listNotesFx(projectId);
	const note = notes.find((candidate) => candidate.noteId === noteId);
	if (note === undefined)
		return yield* Effect.fail(new Error(`Note ${noteId} does not exist in the open project.`));
	return note;
});

const describeNoteMutationFn = (action: "created" | "updated", note: NoteSchema.Type) =>
	[
		`Note ${action}`,
		`ID: ${note.noteId}`,
		`Created at ms: ${note.createdAtMs}`,
		`Updated at ms: ${note.updatedAtMs}`,
	].join("\n");

export namespace registerNoteToolsFx {
	export interface Props {
		readonly notifyProjectChangedFn: (projectId: string) => void;
		readonly readProjectFx: () => Effect.Effect<
			ProjectPayloadSchema.Type,
			unknown,
			ProjectRepository
		>;
		readonly repository: ProjectRepository.Service;
		readonly runToolFn: (
			effect: Effect.Effect<string, unknown, ProjectRepository>,
		) => Promise<CallToolResult>;
		readonly server: McpServer;
	}
}

/** Registers project-scoped note discovery and freshness-guarded mutation tools. */
// Schema preparation must not split the previously synchronous registration segment.
export const registerNoteToolsFx = Effect.fn("registerNoteToolsFx")(function* ({
	notifyProjectChangedFn,
	readProjectFx,
	repository,
	runToolFn,
	server,
}: registerNoteToolsFx.Props) {
	server.registerTool(
		"note_collection",
		{
			annotations: StudioToolAnnotations.readOnly,
			description:
				"List Notes newest first, or search complete content by fuzzy relevance, with previews, IDs and timestamps. Link filters intersect with search before pagination. Full text: note_detail.",
			inputSchema: yield* createCatalogInputSchemaFx(NoteCollectionInputSchema),
		},
		async (input) =>
			runToolFn(
				readProjectFx().pipe(
					Effect.flatMap((project) =>
						repository
							.listNotesFx(project.projectId)
							.pipe(
								Effect.map((notes) =>
									readNoteCollectionTextFn(notes, input, project),
								),
							),
					),
				),
			),
	);
	server.registerTool(
		"note_detail",
		{
			annotations: StudioToolAnnotations.readOnly,
			description:
				"Read complete Markdown, links and timestamps as text. Copy Updated at ms into expectedUpdatedAtMs for Note mutations.",
			inputSchema: yield* createCatalogInputSchemaFx(NoteDetailInputSchema),
		},
		async ({ noteId }) =>
			runToolFn(
				readProjectFx().pipe(
					Effect.flatMap((project) =>
						readNoteFx(repository, project.projectId, noteId).pipe(
							Effect.map((note) => readNoteDetailTextFn(note, project)),
						),
					),
				),
			),
	);
	server.registerTool(
		"create_note",
		{
			annotations: StudioToolAnnotations.create,
			description:
				"Create a Markdown Note with Item/resource links. Notes stay outside Games.",
			inputSchema: yield* createCatalogInputSchemaFx(CreateNoteInputSchema),
		},
		async ({ content, itemUids, resourceUids }) =>
			runToolFn(
				readProjectFx().pipe(
					Effect.flatMap((project) =>
						repository
							.createNoteFx({
								projectId: project.projectId,
								content,
								itemUids,
								resourceUids,
							})
							.pipe(
								Effect.tap(() =>
									notifyProjectChangedFx(
										notifyProjectChangedFn,
										project.projectId,
									),
								),
							),
					),
					Effect.map((note) => describeNoteMutationFn("created", note)),
				),
			),
	);
	server.registerTool(
		"edit_note",
		{
			annotations: StudioToolAnnotations.guardedReplace,
			description:
				"Replace content and both complete link lists; omitted previous UIDs unlink. Requires expectedUpdatedAtMs from note_detail or note_collection.",
			inputSchema: yield* createCatalogInputSchemaFx(EditNoteInputSchema),
		},
		async ({ content, expectedUpdatedAtMs, itemUids, resourceUids, noteId }) =>
			runToolFn(
				readProjectFx().pipe(
					Effect.flatMap((project) =>
						repository
							.updateNoteFx({
								projectId: project.projectId,
								content,
								itemUids,
								resourceUids,
								expectedUpdatedAtMs,
								noteId,
							})
							.pipe(
								Effect.tap(() =>
									notifyProjectChangedFx(
										notifyProjectChangedFn,
										project.projectId,
									),
								),
							),
					),
					Effect.map((note) => describeNoteMutationFn("updated", note)),
				),
			),
	);
	server.registerTool(
		"delete_note",
		{
			annotations: StudioToolAnnotations.guardedReplace,
			description:
				"Delete one Note using expectedUpdatedAtMs from note_detail or note_collection; stale timestamps reject.",
			inputSchema: yield* createCatalogInputSchemaFx(DeleteNoteInputSchema),
		},
		async ({ expectedUpdatedAtMs, noteId }) =>
			runToolFn(
				readProjectFx().pipe(
					Effect.flatMap((project) =>
						repository
							.deleteNoteFx({
								projectId: project.projectId,
								expectedUpdatedAtMs,
								noteId,
							})
							.pipe(
								Effect.tap(() =>
									notifyProjectChangedFx(
										notifyProjectChangedFn,
										project.projectId,
									),
								),
								Effect.as(`Note deleted\nID: ${noteId}`),
							),
					),
				),
			),
	);
}, Effect.uninterruptible);
