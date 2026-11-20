// long-file: 334 lines; one Notes workspace: the saved-note list with its shared enter/exit motion and the edit and compose forms bind one Notes controller.
import { StudioFormLayout } from "~studio/studio-control/ui/StudioFormLayout";
import { FormSectionDivider } from "~/primitive/ui/FormSectionDivider";
import { Scrollable } from "~/primitive/ui/Scrollable";
import { StudioDraftConflictDialog } from "~studio/authoring-session/ui/StudioDraftConflictDialog";
import { match, P } from "ts-pattern";
import { StudioRootCard } from "~studio/authoring-shell/ui/StudioRootCard";
import { NoteForm } from "~studio/project-note/ui/NoteForm";
import { NotebookPen, Pencil, Trash2 } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";

import { Button } from "~/primitive/ui/Button";
import { useNotesController } from "~studio/project-note/ui/useNotesController";
import { StudioDraftUnavailableNotice } from "~studio/authoring-session/ui/StudioDraftUnavailableNotice";
import { Status } from "~/primitive/ui/Status";

import { Markdown } from "~/primitive/ui/Markdown";

import { NoteResourceLinks } from "~studio/project-note/ui/NoteResourceLinks";
import type { ArtworkCatalogFilterSchema } from "~studio/artwork-authoring/schema/ArtworkCatalogFilterSchema";
import { NoteItemLinks } from "~studio/project-note/ui/NoteItemLinks";

const MotionStudioRootCard = motion.create(StudioRootCard);

const dateFormatter = new Intl.DateTimeFormat("en", {
	dateStyle: "medium",
	timeStyle: "short",
});

const iconButtonClassName =
	"size-8 min-h-0 border-0 bg-transparent p-0 text-muted shadow-none hover:border-transparent hover:bg-transparent hover:text-foreground active:bg-transparent disabled:hover:bg-transparent";
const noteMotion = {
	animate: {
		opacity: 1,
		scale: 1,
		y: 0,
	},
	exit: {
		opacity: 0,
		scale: 0.98,
		y: -8,
	},
	initial: {
		opacity: 0,
		scale: 0.98,
		y: -8,
	},
	transition: {
		duration: 0.2,
		ease: [
			0.22,
			1,
			0.36,
			1,
		] as const,
	},
} as const;

interface ProjectNotesProps extends useNotesController.Props {
	readonly artworkFilter?: ArtworkCatalogFilterSchema.Type;
	readonly artworkQuery?: string;
}

/** Draft editors stay left of the saved Notes, with independent scroll areas and unchanged owners. */
export const ProjectNotes = (props: ProjectNotesProps) => {
	const controller = useNotesController(props);
	return (
		<div
			className="h-full min-h-0 min-w-0 overflow-hidden [scrollbar-gutter:stable]"
			data-ui="StudioNotes"
		>
			<StudioDraftConflictDialog confirmation={controller.confirmation} />
			<StudioFormLayout
				fill
				detail={
					<Scrollable
						as="section"
						className="relative grid h-full min-h-0 content-start gap-8"
						data-ui="StudioNotesList"
					>
						{controller.scopeUnavailable ? <StudioDraftUnavailableNotice /> : null}
						{match(controller)
							.with(
								{
									loading: true,
								},
								() => <p className="text-sm text-muted">Loading notes…</p>,
							)
							.with(
								{
									loaded: false,
								},
								() => (
									<div className="flex justify-end">
										<Button
											data-action="retry loading notes"
											onClick={controller.retryFn}
										>
											Retry loading notes
										</Button>
									</div>
								),
							)
							.otherwise(() => (
								<AnimatePresence
									initial={false}
									mode="popLayout"
								>
									{controller.notes.length === 0 ? (
										<motion.div
											key="empty"
											layout="position"
											{...noteMotion}
										>
											<Status
												dataUi="StudioNotesEmpty"
												size="large"
												variant="flat"
												description={
													<Markdown>
														{match(props)
															.with(
																{
																	requiredCurrentResourceUid:
																		P.string,
																	resourceType: "image",
																},
																() =>
																	"Create a note here to keep decisions linked to this Image.",
															)
															.with(
																{
																	requiredCurrentResourceUid:
																		P.string,
																},
																() =>
																	"Create a note here to keep art direction and decisions linked to this Artwork.",
															)
															.with(
																{
																	requiredCurrentItemUid:
																		P.optional(undefined),
																},
																() =>
																	"Capture an idea, reminder, rough plan, or any other project note above.",
															)
															.otherwise(
																() =>
																	"Create a note here to keep ideas and decisions linked to this item.",
															)}
													</Markdown>
												}
												icon={NotebookPen}
												title={match(props)
													.with(
														{
															requiredCurrentResourceUid: P.number,
															resourceType: "image",
														},
														() => "No notes for this Image yet",
													)
													.with(
														{
															requiredCurrentResourceUid: P.number,
														},
														() => "No notes for this Artwork yet",
													)
													.with(
														{
															requiredCurrentItemUid:
																P.optional(undefined),
														},
														() => "Your notes will live here",
													)
													.otherwise(() => "No notes for this item yet")}
											/>
										</motion.div>
									) : (
										controller.notes.map((note) => {
											const editing =
												controller.editingNoteId === note.noteId;
											return (
												<MotionStudioRootCard
													key={note.noteId}
													layout="position"
													className="min-w-0 gap-4 border-b border-line/70 pb-8 last:border-b-0 last:pb-0"
													dataUi="StudioNote"
													{...noteMotion}
												>
													<header className="flex items-center gap-3">
														<time className="text-xs text-subtle">
															{dateFormatter.format(note.updatedAtMs)}
														</time>
														{editing ? null : (
															<div className="ml-auto flex items-center">
																<Button
																	data-action={`edit note ${note.noteId}`}
																	className={iconButtonClassName}
																	disabled={
																		controller.editingNoteId !==
																			undefined ||
																		controller.pending
																	}
																	data-ui="StudioNoteEdit"
																	onClick={() =>
																		controller.startEditFn(note)
																	}
																>
																	<Pencil className="size-4" />
																</Button>

																<Button
																	data-action={`delete note ${note.noteId}`}
																	className={`${iconButtonClassName} hover:text-danger`}
																	disabled={
																		controller.editingNoteId !==
																			undefined ||
																		controller.pending
																	}
																	data-ui="StudioNoteDelete"
																	onClick={() =>
																		controller.removeFn(note)
																	}
																>
																	<Trash2 className="size-4" />
																</Button>
															</div>
														)}
													</header>

													<>
														<div className="min-w-0 break-words">
															<Markdown>{note.content}</Markdown>
														</div>
														<NoteItemLinks
															itemUids={note.itemUids}
															disabled={
																controller.pending ||
																controller.editingNoteId !==
																	undefined
															}
															onUnlinkFn={(itemUid) =>
																controller.unlinkFn(note, itemUid)
															}
														/>
														<NoteResourceLinks
															resourceUids={note.resourceUids}
															disabled={
																controller.pending ||
																controller.editingNoteId !==
																	undefined
															}
															onUnlinkFn={(resourceUid) =>
																controller.unlinkResourceFn(
																	note,
																	resourceUid,
																)
															}
															filter={props.artworkFilter}
															query={props.artworkQuery}
														/>
													</>
												</MotionStudioRootCard>
											);
										})
									)}
								</AnimatePresence>
							))}
					</Scrollable>
				}
			>
				<Scrollable
					className="h-full min-h-0 space-y-3"
					data-ui="StudioNotesForms"
				>
					{controller.error === undefined ? null : (
						<p className="rounded-lg bg-danger/10 p-3 text-sm text-danger">
							{controller.error instanceof Error
								? controller.error.message
								: String(controller.error)}
						</p>
					)}
					{controller.editingNoteId === undefined ? null : (
						<StudioRootCard
							key={controller.editingNoteId}
							dataUi="StudioNoteEditCard"
						>
							<FormSectionDivider
								icon={NotebookPen}
								title="Edit note"
							/>
							{controller.editingNoteUnavailable ? (
								<StudioDraftUnavailableNotice dataUi="StudioNoteUnavailable" />
							) : null}
							<NoteForm
								content={controller.editContent}
								itemUids={controller.editItemUids}
								resourceUids={controller.editResourceUids}
								artworkFilter={props.artworkFilter}
								artworkQuery={props.artworkQuery}
								pending={controller.pending}
								canSave={controller.canSaveEdit}
								saveLabel="Save"
								onContentChangeFn={controller.setEditContentFn}
								onItemUidsChangeFn={controller.setEditItemUidsFn}
								onResourceUidsChangeFn={controller.setEditResourceUidsFn}
								onSaveFn={controller.saveEditFn}
								onCancelFn={controller.cancelEditFn}
							/>
						</StudioRootCard>
					)}
					<StudioRootCard dataUi="StudioNotesComposer">
						<NoteForm
							content={controller.newContent}
							itemUids={controller.newItemUids}
							resourceUids={controller.newResourceUids}
							requiredItemUid={props.requiredCurrentItemUid}
							requiredResourceUid={props.requiredCurrentResourceUid}
							artworkFilter={props.artworkFilter}
							artworkQuery={props.artworkQuery}
							pending={controller.pending}
							canSave={controller.canCreate}
							saveLabel="Create note"
							onContentChangeFn={controller.setNewContentFn}
							onItemUidsChangeFn={controller.setNewItemUidsFn}
							onResourceUidsChangeFn={controller.setNewResourceUidsFn}
							onSaveFn={controller.createFn}
						/>
					</StudioRootCard>
				</Scrollable>
			</StudioFormLayout>
		</div>
	);
};
