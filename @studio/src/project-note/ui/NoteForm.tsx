import { useRef } from "react";
import { Save, Undo2 } from "lucide-react";

import type { ArtworkCatalogFilterSchema } from "~studio/artwork-authoring/schema/ArtworkCatalogFilterSchema";
import { StudioTextarea } from "~studio/studio-control/ui/StudioTextarea";
import { useStudioSaveShortcut } from "~studio/studio-control/ui/useStudioSaveShortcut";
import { NoteContentMaxLength } from "~studio/project-note/constant/NoteContentMaxLength";
import { NoteLinkPickers } from "~studio/project-note/ui/NoteLinkPickers";
import { NoteItemLinks } from "~studio/project-note/ui/NoteItemLinks";
import { NoteResourceLinks } from "~studio/project-note/ui/NoteResourceLinks";
import { PrimaryButton } from "~/primitive/ui/PrimaryButton";
import { LinkButton } from "~/primitive/ui/LinkButton";

/** One draft editor for note creation and edits; callers own persistence and draft state. */
export const NoteForm = ({
	content,
	itemUids,
	resourceUids,
	requiredItemUid,
	requiredResourceUid,
	artworkFilter,
	artworkQuery,
	pending,
	canSave,
	saveLabel,
	onContentChangeFn,
	onItemUidsChangeFn,
	onResourceUidsChangeFn,
	onSaveFn,
	onCancelFn,
}: {
	readonly content: string;
	readonly itemUids: ReadonlyArray<number>;
	readonly resourceUids: ReadonlyArray<number>;
	readonly requiredItemUid?: number;
	readonly requiredResourceUid?: number;
	readonly artworkFilter?: ArtworkCatalogFilterSchema.Type;
	readonly artworkQuery?: string;
	readonly pending: boolean;
	readonly canSave: boolean;
	readonly saveLabel: "Create note" | "Save";
	readonly onContentChangeFn: (content: string) => void;
	readonly onItemUidsChangeFn: (itemUids: ReadonlyArray<number>) => void;
	readonly onResourceUidsChangeFn: (resourceUids: ReadonlyArray<number>) => void;
	readonly onSaveFn: () => void;
	readonly onCancelFn?: () => void;
}) => {
	const formRef = useRef<HTMLElement>(null);
	useStudioSaveShortcut({
		target: formRef,
		saveEnabled: canSave,
		saveFn: onSaveFn,
	});
	return (
		<section
			ref={formRef}
			className="grid min-w-0 gap-3"
			data-ui="StudioNoteForm"
		>
			<StudioTextarea
				maxLength={NoteContentMaxLength}
				maxRows={12}
				minRows={6}
				placeholder="Write a note…"
				disabled={pending}
				value={content}
				onChange={(event) => onContentChangeFn(event.currentTarget.value)}
			/>
			<NoteLinkPickers
				itemUids={itemUids}
				resourceUids={resourceUids}
				disabled={pending}
				onItemUidsChangeFn={onItemUidsChangeFn}
				onResourceUidsChangeFn={onResourceUidsChangeFn}
			/>
			<NoteItemLinks
				itemUids={itemUids}
				requiredItemUid={requiredItemUid}
				disabled={pending}
				onChangeFn={onItemUidsChangeFn}
			/>
			<NoteResourceLinks
				resourceUids={resourceUids}
				requiredResourceUid={requiredResourceUid}
				disabled={pending}
				onChangeFn={onResourceUidsChangeFn}
				filter={artworkFilter}
				query={artworkQuery}
			/>
			<div className="flex flex-wrap items-center justify-end gap-2">
				{onCancelFn === undefined ? null : (
					<LinkButton
						data-action="cancel note edit"
						className="inline-flex items-center gap-1.5"
						disabled={pending}
						onClick={onCancelFn}
					>
						<Undo2 className="size-4" />
						Cancel edit
					</LinkButton>
				)}
				<PrimaryButton
					data-action={saveLabel === "Create note" ? "create note" : "save note"}
					className="gap-2"
					disabled={!canSave}
					cursorIntent={pending ? "progress" : undefined}
					onClick={onSaveFn}
				>
					<Save className="size-4" />
					{saveLabel}
				</PrimaryButton>
			</div>
		</section>
	);
};
