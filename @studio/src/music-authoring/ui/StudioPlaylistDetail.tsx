import type { z } from "zod";
import { useNavigate } from "@tanstack/react-router";
import { ListMusic, Pencil } from "lucide-react";
import type { MusicPlaylistSchema } from "~/game-config/schema/MusicPlaylistSchema";
import { FormSectionDivider } from "~/primitive/ui/FormSectionDivider";
import { PrimaryButtonLink } from "~/primitive/ui/PrimaryButtonLink";
import { Status } from "~/primitive/ui/Status";
import { StudioAudioResourceManager } from "~studio/audio-authoring/ui/StudioAudioResourceManager";
import { useStudioAudioResourceManagerController } from "~studio/audio-authoring/ui/useStudioAudioResourceManagerController";
import { useStudioProject } from "~studio/authoring-session/ui/useStudioProject";
import { StudioPageHelp } from "~studio/authoring-shell/ui/StudioPageHelp";
import { StudioRootCard } from "~studio/authoring-shell/ui/StudioRootCard";
import { StudioSectionShortcutNavigation } from "~studio/authoring-shell/ui/StudioSectionShortcutNavigation";
import { StudioSectionTitle } from "~studio/authoring-shell/ui/StudioSectionTitle";
import { useStudioEditShortcut } from "~studio/authoring-shell/ui/useStudioEditShortcut";
import { useStudioFormNavigation } from "~studio/authoring-shell/ui/useStudioFormNavigation";
import { useStudioShellNavigation } from "~studio/authoring-shell/ui/useStudioShellNavigation";
import { PlaylistHelp } from "~studio/music-authoring/ui/PlaylistHelp";
import { StudioPlaylistDelete } from "~studio/music-authoring/ui/StudioPlaylistDelete";
import { Fact } from "~studio/studio-control/ui/Fact";
import { FactList } from "~studio/studio-control/ui/FactList";
import { ShortcutLabel } from "~studio/studio-control/ui/ShortcutLabel";

const sections = [
	{
		label: "Overview",
		value: "overview",
		shortcut: "o",
	},
	{
		label: "Delete",
		value: "delete",
		shortcut: "d",
	},
] as const;

/** Inspects one saved playlist; its songs keep preview playback but offer no selection. */
export const StudioPlaylistDetail = ({
	playlistUid,
	playlist,
	section,
}: {
	readonly playlistUid: number;
	readonly playlist: z.infer<typeof MusicPlaylistSchema>;
	readonly section: (typeof sections)[number]["value"];
}) => {
	const project = useStudioProject();
	const navigation = useStudioShellNavigation();
	const navigate = useNavigate();
	const { canActFn } = useStudioFormNavigation({
		projectId: project.projectId,
		identity: JSON.stringify([
			"playlist-detail",
			playlistUid,
		]),
	});
	const editActionRef = useStudioEditShortcut();
	const audio = useStudioAudioResourceManagerController({
		type: "music",
	});
	const params = {
		projectId: project.projectId,
		playlistUid,
	};
	const resourceByUid = new Map(
		audio.resources.map((resource) => [
			resource.uid,
			resource,
		]),
	);
	const resources = playlist.tracks.flatMap((uid) => {
		const resource = resourceByUid.get(uid);
		return resource === undefined
			? []
			: [
					resource,
				];
	});
	const openSectionFn = (section: (typeof sections)[number]["value"]) => {
		if (!canActFn()) return;
		void navigate({
			to: "/studio/$projectId/playlists/$playlistUid/detail",
			params,
			search: {
				section,
			},
			replace: true,
		});
	};
	return (
		<div
			className="h-full min-h-0 min-w-0"
			data-ui="StudioPlaylistDetail"
		>
			<StudioAudioResourceManager
				contentMode={section === "delete" ? "viewport" : "scroll"}
				formLayout={section !== "delete"}
				headerTitle={
					<StudioSectionTitle
						section="Playlist"
						name={playlist.title}
					/>
				}
				heading={
					section === "delete" ? null : (
						<div className="grid gap-4">
							<StudioRootCard>
								<FactList columns={3}>
									<Fact
										label="Name"
										value={playlist.title}
									/>
									<Fact
										label="Default on start"
										value={
											project.config.music?.defaultPlaylistUid === playlistUid
												? "Yes"
												: "No"
										}
									/>
									<Fact
										label="Tracks"
										value={playlist.tracks.length}
									/>
								</FactList>
							</StudioRootCard>
							<FormSectionDivider title="Playlist tracks" />
						</div>
					)
				}
				controller={audio}
				resources={resources}
				importEnabled={false}
				backTo="/studio/$projectId/playlists"
				help={<StudioPageHelp {...PlaylistHelp} />}
				headerActions={
					section === "delete" ? undefined : (
						<PrimaryButtonLink
							data-action="edit playlist"
							to="/studio/$projectId/playlists/$playlistUid/form"
							params={params}
							ref={editActionRef}
							onClick={(event) => {
								if (!canActFn()) event.preventDefault();
							}}
							className="h-10 min-h-10 gap-2 px-3 py-2 text-sm"
						>
							<Pencil className="size-4" />
							<ShortcutLabel
								label="Edit"
								shortcut="e"
							/>
						</PrimaryButtonLink>
					)
				}
				secondaryNavigation={
					<StudioSectionShortcutNavigation
						dataUi="StudioPlaylistSection"
						value={section}
						onChangeFn={openSectionFn}
						enabled={navigation.enabled}
						options={sections}
					/>
				}
			>
				{section === "delete" ? (
					<StudioPlaylistDelete
						playlistUid={playlistUid}
						playlist={playlist}
					/>
				) : null}
				{section === "overview" && playlist.tracks.length === 0 ? (
					<Status
						dataUi="StudioPlaylistEmpty"
						icon={ListMusic}
						size="large"
						title="No tracks in this playlist"
						description="An empty playlist plays silence."
						variant="flat"
					/>
				) : null}
			</StudioAudioResourceManager>
		</div>
	);
};
