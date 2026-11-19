import { createClientOnlyFn } from "@tanstack/react-start";
import { StudioAudioResourceManager } from "~studio/audio-authoring/ui/StudioAudioResourceManager";
import { StudioSectionShortcutNavigation } from "~studio/authoring-shell/ui/StudioSectionShortcutNavigation";
import { useStudioMusicManagerController } from "~studio/music-authoring/ui/useStudioMusicManagerController";

/** Renders the Music media library independently of playlist membership. */
export const StudioMusicManager = createClientOnlyFn(() => {
	const controller = useStudioMusicManagerController();
	return (
		<StudioAudioResourceManager
			controller={controller}
			resources={controller.music}
			secondaryNavigation={
				<StudioSectionShortcutNavigation
					dataUi="StudioMusicView"
					onChangeFn={controller.setViewFn}
					options={[
						{
							label: "All",
							value: "all",
							shortcut: "a",
						},
						{
							label: "Unused",
							value: "unused",
							shortcut: "u",
						},
					]}
					value={controller.view}
				/>
			}
		/>
	);
});
