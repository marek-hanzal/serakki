import { Markdown } from "~/primitive/ui/Markdown";
import { createClientOnlyFn } from "@tanstack/react-start";
import { ListMusic } from "lucide-react";
import { useMemo } from "react";
import { useStudioProject } from "~studio/authoring-session/ui/useStudioProject";
import { StudioCatalogPage } from "~studio/authoring-shell/ui/StudioCatalogPage";
import { StudioHistoryBackButton } from "~studio/authoring-shell/ui/StudioHistoryBackButton";
import { StudioPageHelp } from "~studio/authoring-shell/ui/StudioPageHelp";
import { StudioReferenceRow } from "~studio/authoring-shell/ui/StudioReferenceRow";
import { StudioSectionBar } from "~studio/authoring-shell/ui/StudioSectionBar";
import { useStudioCatalogSearch } from "~studio/authoring-shell/ui/useStudioCatalogSearch";

/** Projects the project's playlists and optional default selection. */
export const StudioPlaylists = createClientOnlyFn(() => {
	const project = useStudioProject();
	const all = useMemo(
		() =>
			Object.entries(project.config.music?.playlists ?? {}).map(([uid, playlist]) => ({
				...playlist,
				uid: Number(uid),
			})),
		[
			project.config.music?.playlists,
		],
	);
	const search = useStudioCatalogSearch(all);
	return (
		<StudioCatalogPage
			dataUi="StudioPlaylists"
			title="Playlists"
			entity="playlist"
			icon={ListMusic}
			count={all.length}
			matchCount={search.matches.length}
			search={search}
			emptyDescription="Create a playlist and choose songs from your track library."
			back={
				<StudioHistoryBackButton
					to="/studio/$projectId/audio/$audioType"
					params={{
						projectId: project.projectId,
						audioType: "music",
					}}
				/>
			}
			create={{
				"data-action": "create playlist",
				to: "/studio/$projectId/playlists/new",
				params: {
					projectId: project.projectId,
				},
			}}
			secondaryNavigation={
				<StudioSectionBar
					help={
						<StudioPageHelp
							title="Playlists"
							content={
								<Markdown>
									{
										"Give a group of songs a name and save it as a playlist.\n\n- Import songs in **Tracks**. Playlists select from the existing library.\n- Create a playlist to open **Detail** and enter its name. Return to **Detail** whenever you want to rename it.\n- Use **All**, **Playlist**, or **Unused** and click song rows to add or remove them.\n- **Play** previews a song without changing its selection.\n- **Save** keeps your playlist changes. **Discard** returns to the saved version.\n- Each song can belong to more than one playlist.\n- Open **Delete** to remove a saved playlist. Its songs stay in the track library.\n- **Default on start** selects this playlist for new games. Leave every playlist unselected to start in silence. An empty playlist also plays silence. **Playlist** outcomes switch the game's background playlist with a smooth crossfade.\n"
									}
								</Markdown>
							}
						/>
					}
				/>
			}
		>
			<div
				className="ak-list grid"
				data-ui="StudioPlaylistList"
			>
				{search.matches.map((playlist) => (
					<StudioReferenceRow
						key={playlist.uid}
						title={playlist.title}
						detail={`${playlist.tracks.length} Tracks${project.config.music?.defaultPlaylistUid === playlist.uid ? " · Default on start" : ""}`}
						leading={<ListMusic className="size-6 shrink-0 text-accent" />}
						link={{
							"data-action": `open playlist ${playlist.uid}`,
							to: "/studio/$projectId/playlists/$playlistUid/detail",
							params: {
								projectId: project.projectId,
								playlistUid: playlist.uid,
							},
						}}
					/>
				))}
			</div>
		</StudioCatalogPage>
	);
});
