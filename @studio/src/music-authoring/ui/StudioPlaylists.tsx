import { StudioSectionTitle } from "~studio/authoring-shell/ui/StudioSectionTitle";
import { Markdown } from "~/primitive/ui/Markdown";
import { createClientOnlyFn } from "@tanstack/react-start";
import { ArrowRight, ListMusic, Plus } from "lucide-react";
import { useMemo, useState } from "react";
import { useStudioProject } from "~studio/authoring-session/ui/useStudioProject";
import { StudioHistoryBackButton } from "~studio/authoring-shell/ui/StudioHistoryBackButton";
import { StudioPageHelp } from "~studio/authoring-shell/ui/StudioPageHelp";
import { StudioSectionBar } from "~studio/authoring-shell/ui/StudioSectionBar";
import { StudioSectionPage } from "~studio/authoring-shell/ui/StudioSectionPage";
import { useStudioEntry } from "~studio/studio-entry/ui/useStudioEntry";
import { ButtonLink } from "~studio/studio-control/ui/ButtonLink";
import { PrimaryButtonLink } from "~/primitive/ui/PrimaryButtonLink";
import { SearchInput } from "~/primitive/ui/SearchInput";
import { Status } from "~/primitive/ui/Status";
import { createFuzzySearchFn } from "~/fuzzy-search/fn/createFuzzySearchFn";
import { useDebouncedSearchQuery } from "~/primitive/ui/useDebouncedSearchQuery";

/** Projects the project's playlists and optional default selection. */
export const StudioPlaylists = createClientOnlyFn(() => {
	const project = useStudioProject();
	const studioEntry = useStudioEntry();
	const [query, setQueryFn] = useState("");
	const all = useMemo(
		() =>
			Object.entries(project.config.music?.playlists ?? {})
				.map(
					([uid, playlist]) =>
						[
							Number(uid),
							playlist,
						] as const,
				)
				.sort(
					([leftUid, left], [rightUid, right]) =>
						left.title.localeCompare(right.title, undefined, {
							sensitivity: "base",
						}) || leftUid - rightUid,
				),
		[
			project.config.music?.playlists,
		],
	);
	const search = useDebouncedSearchQuery(query);
	const searchFn = useMemo(
		() =>
			createFuzzySearchFn({
				candidates: all.map(([uid, playlist]) => ({
					value: [
						uid,
						playlist,
					] as const,
					terms: [
						playlist.title,
					],
					identityTerms: [
						uid,
					],
				})),
			}),
		[
			all,
		],
	);
	const playlists = useMemo(
		() => searchFn(search),
		[
			searchFn,
			search,
		],
	);
	const createButton = (
		<PrimaryButtonLink
			data-action="create playlist"
			from={studioEntry}
			to="./playlists/new"
			params={{
				projectId: project.projectId,
			}}
			className="h-10 min-h-10 gap-2 px-3 py-2 text-sm"
		>
			<Plus className="size-4" />
			New playlist
		</PrimaryButtonLink>
	);
	return (
		<StudioSectionPage
			header={
				<header className="flex min-w-0 items-center gap-2">
					<StudioHistoryBackButton
						from={studioEntry}
						to="./music"
						params={{
							projectId: project.projectId,
						}}
					/>
					<SearchInput
						value={query}
						onValueChangeFn={setQueryFn}
						containerClassName="min-w-64 flex-1"
						className="h-10 min-h-10 w-full rounded-lg border border-control-border bg-[var(--ak-studio-background)] px-3 text-sm text-foreground outline-none placeholder:text-muted"
						data-ui="StudioPlaylistSearch"
						placeholder={`Search playlists… (${all.length})`}
					/>
					{createButton}
				</header>
			}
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
				>
					<StudioSectionTitle section="Playlists" />
				</StudioSectionBar>
			}
		>
			<div
				data-ui="StudioPlaylists"
				className="grid w-full min-w-0 gap-3"
			>
				{playlists.length === 0 ? (
					<Status
						icon={ListMusic}
						size="large"
						variant="flat"
						title={all.length === 0 ? "No playlists yet" : "No matching playlists"}
						description={
							all.length === 0
								? "Create a playlist and choose songs from your track library."
								: "Try a different search."
						}
						action={all.length === 0 ? createButton : undefined}
					/>
				) : (
					<ul
						className="ak-list grid gap-2"
						data-ui="StudioPlaylistList"
					>
						{playlists.map(([uid, playlist]) => (
							<li
								key={uid}
								className="ak-list-row ak-list-row-interactive relative grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-4 p-4"
							>
								<ListMusic className="size-6 text-accent" />
								<div className="grid min-w-0 gap-1">
									<ButtonLink
										data-action={`open playlist ${uid}`}
										from={studioEntry}
										to="./playlists/$playlistUid/detail"
										params={{
											projectId: project.projectId,
											playlistUid: uid,
										}}
										className="min-h-0 w-fit max-w-full justify-start border-0 bg-transparent p-0 text-left shadow-none before:absolute before:inset-0 before:content-[''] hover:bg-transparent"
									>
										<span className="truncate">{playlist.title}</span>
									</ButtonLink>
									<p className="text-sm text-muted">
										{playlist.tracks.length} Tracks
										{project.config.music?.defaultPlaylistUid === uid
											? " · Default on start"
											: ""}
									</p>
								</div>
								<ArrowRight className="size-4 text-muted" />
							</li>
						))}
					</ul>
				)}
			</div>
		</StudioSectionPage>
	);
});
