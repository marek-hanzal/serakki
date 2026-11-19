import type { StudioFileRouteId } from "~studio/studio-entry/type/StudioFileRouteId";
import { createClientOnlyFn } from "@tanstack/react-start";
import { getRouteApi } from "@tanstack/react-router";
import { useStudioProject } from "~studio/authoring-session/ui/useStudioProject";
import { useStudioRetainedSource } from "~studio/authoring-session/ui/useStudioRetainedSource";
import { StudioHistoryBackButton } from "~studio/authoring-shell/ui/StudioHistoryBackButton";
import { StudioSectionPage } from "~studio/authoring-shell/ui/StudioSectionPage";
import { StudioPlaylistForm } from "~studio/music-authoring/ui/StudioPlaylistForm";
import { useStudioEntry } from "~studio/studio-entry/ui/useStudioEntry";

export const createStudioProjectIdPlaylistsPlaylistUidDetailViewFn = createClientOnlyFn(
	(
		routeId: StudioFileRouteId<
			| "/desktop/studio/$projectId/playlists/$playlistUid"
			| "/studio-demo/studio/$projectId/playlists/$playlistUid"
		>,
	) => ({
		component: () => {
			const { playlistUid } = getRouteApi(routeId).useParams();
			const project = useStudioProject();
			const studioEntry = useStudioEntry();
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
								from={studioEntry}
								to="./playlists"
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
		},
	}),
);
