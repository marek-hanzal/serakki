import { createClientOnlyFn } from "@tanstack/react-start";
import { getRouteApi } from "@tanstack/react-router";
import { useStudioProject } from "~studio/authoring-session/ui/useStudioProject";
import { useStudioRetainedSource } from "~studio/authoring-session/ui/useStudioRetainedSource";
import { StudioHistoryBackButton } from "~studio/authoring-shell/ui/StudioHistoryBackButton";
import { StudioSectionPage } from "~studio/authoring-shell/ui/StudioSectionPage";
import { StudioPlaylistForm } from "~studio/music-authoring/ui/StudioPlaylistForm";

const route = getRouteApi("/_app/studio/$projectId/playlists/$playlistUid");

export const StudioProjectIdPlaylistsPlaylistUidDetailView = createClientOnlyFn(() => {
	const { playlistUid } = route.useParams();
	const project = useStudioProject();
	const playlist = project.config.music?.playlists[playlistUid];
	const seed = useStudioRetainedSource(
		JSON.stringify([
			project.projectId,
			"playlist",
			playlistUid,
		]),
		playlist,
	);
	if (seed === undefined)
		return (
			<StudioSectionPage
				header={
					<StudioHistoryBackButton
						to="/studio/$projectId/playlists"
						params={{
							projectId: project.projectId,
						}}
					/>
				}
			>
				<p>Playlist not found.</p>
			</StudioSectionPage>
		);
	return (
		<StudioPlaylistForm
			key={`${project.projectId}:${playlistUid}`}
			playlistUid={playlistUid}
			playlist={seed}
		/>
	);
});
