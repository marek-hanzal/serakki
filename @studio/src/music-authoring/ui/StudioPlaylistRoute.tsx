import { createClientOnlyFn } from "@tanstack/react-start";
import { getRouteApi } from "@tanstack/react-router";
import { useStudioProject } from "~studio/authoring-session/ui/useStudioProject";
import { useStudioRetainedSource } from "~studio/authoring-session/ui/useStudioRetainedSource";
import { StudioHistoryBackButton } from "~studio/authoring-shell/ui/StudioHistoryBackButton";
import { StudioSectionPage } from "~studio/authoring-shell/ui/StudioSectionPage";
import { StudioPlaylistDetail } from "~studio/music-authoring/ui/StudioPlaylistDetail";
import { StudioPlaylistForm } from "~studio/music-authoring/ui/StudioPlaylistForm";
import type { PlaylistSectionSearchSchema } from "~studio/music-authoring/schema/PlaylistSectionSearchSchema";

const route = getRouteApi("/_app/studio/$projectId/playlists/$playlistUid");

/** The View reads the fresh playlist; Edit and the View's own deletion keep the retained source. */
export const StudioPlaylistRoute = createClientOnlyFn(
	({
		mode,
		section = "overview",
	}: {
		readonly mode: "detail" | "form";
		readonly section?: PlaylistSectionSearchSchema.Type["section"];
	}) => {
		const { playlistUid } = route.useParams();
		const project = useStudioProject();
		const playlist = project.config.music?.playlists[playlistUid];
		const identity = JSON.stringify([
			project.projectId,
			"playlist",
			playlistUid,
		]);
		const retained = useStudioRetainedSource(identity, playlist);
		const source = mode === "form" || section === "delete" ? retained : playlist;
		if (source === undefined)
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
		return mode === "form" ? (
			<StudioPlaylistForm
				key={identity}
				playlistUid={playlistUid}
				playlist={source}
			/>
		) : (
			<StudioPlaylistDetail
				key={identity}
				playlistUid={playlistUid}
				playlist={source}
				section={section}
			/>
		);
	},
);
