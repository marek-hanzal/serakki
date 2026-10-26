import { createClientOnlyFn } from "@tanstack/react-start";
import { MousePointer2 } from "lucide-react";
import { useResourceUrl } from "~/authoring-session/ui/useResourceUrl";
import { useStudioProject } from "~/authoring-session/ui/useStudioProject";
import { StudioHistoryBackButton } from "~/authoring-shell/ui/StudioHistoryBackButton";
import { StudioSectionNavigation } from "~/authoring-shell/ui/StudioSectionNavigation";
import { StudioSectionPage } from "~/authoring-shell/ui/StudioSectionPage";
import { DefaultGameCursor } from "~/game-scene/constant/DefaultGameCursor";
import { MediaImage } from "~/resource-delivery/ui/MediaImage";
import { useStudioEntry } from "~/studio-entry/ui/useStudioEntry";
import { useTranslator } from "~/translation/ui/useTranslator";
import { ArtworkCardLink } from "~/ui/ui/ArtworkCardLink";

/** Cursor slots use the same artwork-first catalog and routed editor as other Studio resources. */
export const StudioCursors = createClientOnlyFn(() => {
	const project = useStudioProject();
	const studioEntry = useStudioEntry();
	const translator = useTranslator();
	const cursor = project.config.cursors.default;
	const resourceUrl = useResourceUrl(cursor?.artwork);
	const url = cursor === undefined ? DefaultGameCursor.url : resourceUrl;
	const artworkTitle =
		cursor === undefined
			? translator.textFn("Built-in artwork")
			: (project.resources.find(({ uid }) => uid === cursor.artwork)?.title ??
				cursor.artwork);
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
						<h1 className="flex items-center gap-2 text-xl font-semibold">
							<MousePointer2 className="size-5 text-accent" />
							{translator.textFn("Cursors")}
						</h1>
					}
				/>
			}
		>
			<div
				data-ui="StudioCursors"
				className="grid grid-cols-[repeat(auto-fill,minmax(19rem,1fr))] gap-3"
			>
				<ArtworkCardLink
					data-action="edit default cursor"
					data-ui="StudioCursorCard"
					from={studioEntry}
					to="./cursors/default/edit"
					params={{
						projectId: project.projectId,
					}}
					label={translator.textFn("Default cursor")}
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
			</div>
		</StudioSectionPage>
	);
});
