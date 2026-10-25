import { createClientOnlyFn } from "@tanstack/react-start";
import { getRouteApi } from "@tanstack/react-router";
import { useStudioProject } from "~/authoring-session/ui/useStudioProject";
import { useStudioRetainedSource } from "~/authoring-session/ui/useStudioRetainedSource";
import { StudioHistoryBackButton } from "~/authoring-shell/ui/StudioHistoryBackButton";
import { StudioSectionPage } from "~/authoring-shell/ui/StudioSectionPage";
import { StudioPlaylistForm } from "~/music-authoring/ui/StudioPlaylistForm";
import { useStudioEntry } from "~/studio-entry/ui/useStudioEntry";
import { Tx } from "~/translation/ui/Tx";

export const createStudioProjectIdPlaylistsPlaylistUidDetailViewFn = createClientOnlyFn(
	(
		routeId:
			| "/desktop/studio/$projectId/playlists/$playlistUid"
			| "/my/studio/$projectId/playlists/$playlistUid"
			| "/studio-demo/studio/$projectId/playlists/$playlistUid",
	) => ({
		component: () => {
			const { playlistUid } = getRouteApi(routeId).useParams();
			const project = useStudioProject();
			const studioEntry = useStudioEntry();
			const playlist = Object.entries(project.config.music?.playlists ?? {}).find(
				([uid]) => uid === playlistUid,
			)?.[1];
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
						<p>
							<Tx label="Playlist not found." />
						</p>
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
