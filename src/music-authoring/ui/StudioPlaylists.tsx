import { createClientOnlyFn } from "@tanstack/react-start";
import { ArrowRight, ListMusic, Plus } from "lucide-react";
import { useState } from "react";
import { useStudioProject } from "~/authoring-session/ui/useStudioProject";
import { StudioHistoryBackButton } from "~/authoring-shell/ui/StudioHistoryBackButton";
import { StudioPageHelp } from "~/authoring-shell/ui/StudioPageHelp";
import { StudioSectionBar } from "~/authoring-shell/ui/StudioSectionBar";
import { StudioSectionPage } from "~/authoring-shell/ui/StudioSectionPage";
import { useStudioEntry } from "~/studio-entry/ui/useStudioEntry";
import { useTranslator } from "~/translation/ui/useTranslator";
import { Mx } from "~/translation/ui/Mx";
import { ButtonLink } from "~/ui/ui/ButtonLink";
import { PrimaryButtonLink } from "~/ui/ui/PrimaryButtonLink";
import { SearchInput } from "~/ui/ui/SearchInput";
import { Status } from "~/ui/ui/Status";

/** Projects the project's named playlists; Music keeps its independent global pool. */
export const StudioPlaylists = createClientOnlyFn(() => {
	const project = useStudioProject();
	const studioEntry = useStudioEntry();
	const translator = useTranslator();
	const [query, setQueryFn] = useState("");
	const all = Object.entries(project.config.music?.playlists ?? {});
	const playlists = all
		.filter(([uid, playlist]) =>
			`${playlist.title} ${uid}`.toLocaleLowerCase().includes(query.toLocaleLowerCase()),
		)
		.sort(
			([leftUid, left], [rightUid, right]) =>
				left.title.localeCompare(right.title, undefined, {
					sensitivity: "base",
				}) || leftUid.localeCompare(rightUid),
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
			{translator.textFn("New playlist")}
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
						placeholder={`${translator.textFn("Search playlists…")} (${all.length})`}
					/>
					{createButton}
				</header>
			}
			secondaryNavigation={
				<StudioSectionBar
					help={
						<StudioPageHelp
							title={translator.textFn("Playlists")}
							content={<Mx label="Playlists help" />}
						/>
					}
				>
					<h1 className="text-sm font-semibold">{translator.textFn("Playlists")}</h1>
				</StudioSectionBar>
			}
		>
			<div
				data-ui="StudioPlaylists"
				className="mx-auto grid max-w-[90rem] gap-3"
			>
				{playlists.length === 0 ? (
					<Status
						icon={ListMusic}
						size="large"
						variant="flat"
						title={translator.textFn(
							all.length === 0 ? "No playlists yet" : "No matching playlists",
						)}
						description={translator.textFn(
							all.length === 0
								? "Create a playlist and choose songs from your Music library."
								: "Try a different search.",
						)}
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
										{playlist.tracks.length} {translator.textFn("Tracks")} ·{" "}
										{uid}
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
