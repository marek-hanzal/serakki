import { StudioSectionTitle } from "~studio/authoring-shell/ui/StudioSectionTitle";
import { createClientOnlyFn } from "@tanstack/react-start";
import { MousePointer2 } from "lucide-react";
import { useResourceUrl } from "~studio/authoring-session/ui/useResourceUrl";
import { useStudioProject } from "~studio/authoring-session/ui/useStudioProject";
import { StudioHistoryBackButton } from "~studio/authoring-shell/ui/StudioHistoryBackButton";
import { StudioSectionNavigation } from "~studio/authoring-shell/ui/StudioSectionNavigation";
import { StudioSectionPage } from "~studio/authoring-shell/ui/StudioSectionPage";
import { BuiltinGameCursors } from "~/game-scene/constant/BuiltinGameCursors";
import { CursorSlotEnumSchema } from "~/game-config/schema/CursorSlotEnumSchema";
import { CursorSlotLabels } from "~/game-config/constant/CursorSlotLabels";
import { MediaImage } from "~/resource-delivery/ui/MediaImage";
import { useStudioEntry } from "~studio/studio-entry/ui/useStudioEntry";
import { ArtworkCardLink } from "~studio/studio-control/ui/ArtworkCardLink";

const StudioCursorCard = ({ cursorId }: { readonly cursorId: CursorSlotEnumSchema.Type }) => {
	const project = useStudioProject();
	const studioEntry = useStudioEntry();
	const cursor = project.config.cursors[cursorId];
	const resourceUrl = useResourceUrl(cursor?.artwork);
	const url = cursor === undefined ? BuiltinGameCursors[cursorId].url : resourceUrl;
	const artworkTitle =
		cursor === undefined
			? "Built-in artwork"
			: (project.resources.find(({ uid }) => uid === cursor.artwork)?.title ??
				cursor.artwork);
	return (
		<ArtworkCardLink
			data-action={`edit ${cursorId} cursor`}
			data-ui="StudioCursorCard"
			data-cursor-slot={cursorId}
			from={studioEntry}
			to="./cursors/$cursorId/edit"
			params={{
				projectId: project.projectId,
				cursorId,
			}}
			label={CursorSlotLabels[cursorId]}
			description={artworkTitle}
			artwork={
				<span className="relative grid aspect-square w-66 max-w-full place-items-center">
					{url === undefined ? null : (
						<MediaImage
							src={url}
							alt=""
							draggable={false}
							className="absolute inset-0 size-full object-contain"
						/>
					)}
				</span>
			}
		/>
	);
};

/** Cursor slots use the same artwork-first catalog and routed editor as other Studio resources. */
export const StudioCursors = createClientOnlyFn(() => {
	const project = useStudioProject();
	const studioEntry = useStudioEntry();
	return (
		<StudioSectionPage
			scrollRestorationId="studio-cursors"
			header={
				<StudioSectionNavigation
					leading={
						<StudioHistoryBackButton
							from={studioEntry}
							to="./items/list"
							params={{
								projectId: project.projectId,
							}}
						/>
					}
					title={
						<StudioSectionTitle
							section="Cursors"
							leading={<MousePointer2 className="size-5 text-accent" />}
						/>
					}
				/>
			}
		>
			<div
				data-ui="StudioCursors"
				className="grid grid-cols-[repeat(auto-fill,minmax(19rem,1fr))] gap-3"
			>
				{CursorSlotEnumSchema.options.map((cursorId) => (
					<StudioCursorCard
						key={cursorId}
						cursorId={cursorId}
					/>
				))}
			</div>
		</StudioSectionPage>
	);
});
