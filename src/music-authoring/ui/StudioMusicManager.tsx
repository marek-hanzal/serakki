import type { ProjectResourceSchema } from "~/project-authoring/schema/ProjectResourceSchema";
import { ListMusic, LoaderCircle } from "lucide-react";
import { createClientOnlyFn } from "@tanstack/react-start";

import { StudioAudioResourceManager } from "~/audio-authoring/ui/StudioAudioResourceManager";
import { StudioSectionShortcutNavigation } from "~/authoring-shell/ui/StudioSectionShortcutNavigation";
import { useStudioMusicManagerController } from "~/music-authoring/ui/useStudioMusicManagerController";

import { useTranslator } from "~/translation/ui/useTranslator";
import { readDataUiFn } from "~/ui/fn/readDataUiFn";
import { LinkButton } from "~/ui/ui/LinkButton";
import { Tooltip } from "~/ui/ui/Tooltip";

/** Renders Music-specific playlist selection over the shared audio library. */
export const StudioMusicManager = createClientOnlyFn(() => {
	const translator = useTranslator();
	const controller = useStudioMusicManagerController();
	const viewOptions = [
		{
			label: translator.textFn("All"),
			value: "all",
			shortcut: "a",
		},
		{
			label: translator.textFn("Playlist"),
			value: "playlist",
			shortcut: "p",
		},
		{
			label: translator.textFn("Unused"),
			value: "unused",
			shortcut: "u",
		},
	] as const satisfies ReadonlyArray<{
		readonly label: string;
		readonly shortcut: string;
		readonly value: useStudioMusicManagerController.View;
	}>;
	const renderResourceActionFn = (resource: ProjectResourceSchema.Type) => {
		const inPlaylist = controller.playlistResourceUids.has(resource.uid);
		const togglingPlaylist =
			controller.playlistPending && controller.togglingPlaylistResourceUid === resource.uid;
		return (
			<Tooltip
				content={translator.textFn(inPlaylist ? "Remove from playlist" : "Add to playlist")}
				placement="left"
			>
				<LinkButton
					data-action={`${inPlaylist ? "remove from" : "add to"} playlist ${resource.uid}`}
					className="grid size-10 shrink-0 place-items-center text-muted hover:text-muted data-[ui-selected=true]:text-accent data-[ui-selected=true]:hover:text-accent"
					cursorIntent={togglingPlaylist ? "progress" : undefined}
					disabled={controller.playlistDisabled}
					onClick={(event) => {
						event.stopPropagation();
						controller.togglePlaylistFn(resource.uid);
					}}
					{...readDataUiFn({
						dataUi: "StudioMusicPlaylist",
						state: {
							pending: togglingPlaylist,
							selected: inPlaylist,
						},
					})}
				>
					{togglingPlaylist ? (
						<LoaderCircle className="size-4 animate-spin" />
					) : (
						<ListMusic className="size-4" />
					)}
				</LinkButton>
			</Tooltip>
		);
	};

	return (
		<StudioAudioResourceManager
			controller={controller}
			extraError={controller.playlistError}
			renderResourceActionFn={renderResourceActionFn}
			resources={controller.music}
			secondaryNavigation={
				<StudioSectionShortcutNavigation
					dataUi="StudioMusicView"
					onChangeFn={controller.setViewFn}
					options={viewOptions}
					value={controller.view}
				/>
			}
		/>
	);
});
