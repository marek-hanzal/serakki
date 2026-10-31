import { createClientOnlyFn } from "@tanstack/react-start";
import { Sparkles, ArrowRight, Plus, SearchX, Unplug } from "lucide-react";
import { useMemo, useState } from "react";
import { readInfluenceUsesFn } from "~/influence/fn/readInfluenceUsesFn";
import { readInfluenceChangeLabelFn } from "~/influence/fn/readInfluenceChangeLabelFn";
import { useStudioProject } from "~/authoring-session/ui/useStudioProject";
import { StudioHistoryBackButton } from "~/authoring-shell/ui/StudioHistoryBackButton";
import { StudioPageHelp } from "~/authoring-shell/ui/StudioPageHelp";
import { StudioSectionBar } from "~/authoring-shell/ui/StudioSectionBar";
import { StudioSectionPage } from "~/authoring-shell/ui/StudioSectionPage";
import { StudioSectionShortcutNavigation } from "~/authoring-shell/ui/StudioSectionShortcutNavigation";
import { useStudioEntry } from "~/studio-entry/ui/useStudioEntry";
import { ButtonLink } from "~/ui/ui/ButtonLink";
import { Markdown } from "~/ui/ui/Markdown";
import { PrimaryButtonLink } from "~/ui/ui/PrimaryButtonLink";
import { SearchInput } from "~/ui/ui/SearchInput";
import { Status } from "~/ui/ui/Status";
import { createFuzzySearchFn } from "~/fuzzy-search/fn/createFuzzySearchFn";
import { useDebouncedSearchQuery } from "~/ui/ui/useDebouncedSearchQuery";

const influenceFilters = [
	{
		icon: Sparkles,
		label: "All",
		value: "all",
		shortcut: "a",
	},
	{
		icon: Unplug,
		label: "Unused",
		value: "unused",
		shortcut: "u",
	},
] as const;

const influenceHelp = {
	title: "Influences",
	content: (
		<Markdown>
			{
				"**An Influence names a change that applies when its Condition passes.** Keep a shared idea in one definition and use it wherever that kind of change is supported.\n\nFor example, attach **Pollution** to several crop recipes to make them take longer near smoke. A shrine could instead reduce a jump's material cost once a matching cost change is available. The place using an Influence decides which kinds of change it accepts.\n\n**All** shows the whole catalog. **Unused** shows Influences with no saved Production assignments. Each assignment counts as one use, even when its Condition currently fails. Remove those references before deleting an Influence."
			}
		</Markdown>
	),
} satisfies StudioPageHelp.Content;

/** Lists the canonical Influence catalogue; search is local presentation state only. */
export const StudioInfluences = createClientOnlyFn(() => {
	const project = useStudioProject();
	const studioEntry = useStudioEntry();
	const [query, setQueryFn] = useState("");
	const [filter, setFilterFn] = useState<"all" | "unused">("all");
	const search = useDebouncedSearchQuery(query).trim();
	const usesByUid = useMemo(
		() =>
			new Map(
				project.config.influences.map(({ uid }) => [
					uid,
					readInfluenceUsesFn(uid, project.config),
				]),
			),
		[
			project.config,
		],
	);
	const searchFn = useMemo(
		() =>
			createFuzzySearchFn({
				candidates: [
					...project.config.influences,
				]
					.sort(
						(left, right) =>
							left.title.localeCompare(right.title, undefined, {
								sensitivity: "base",
							}) || left.uid.localeCompare(right.uid),
					)
					.map((influence) => ({
						value: influence,
						terms: [
							influence.title,
						],
						identityTerms: [
							influence.uid,
						],
					})),
			}),
		[
			project.config.influences,
		],
	);
	const entries = useMemo(
		() =>
			searchFn(search).filter(
				({ uid }) => filter === "all" || (usesByUid.get(uid)?.length ?? 0) === 0,
			),
		[
			searchFn,
			search,
			filter,
			usesByUid,
		],
	);
	const createButton = (
		<PrimaryButtonLink
			data-action="create influence"
			from={studioEntry}
			to="./influences/new"
			params={{
				projectId: project.projectId,
			}}
			className="h-10 min-h-10 gap-2 px-3 py-2 text-sm"
		>
			<Plus className="size-4" />
			New Influence
		</PrimaryButtonLink>
	);
	return (
		<StudioSectionPage
			fillContent={entries.length === 0}
			scrollRestorationId="studio-influences-list"
			header={
				<header className="flex min-w-0 items-center gap-2">
					<StudioHistoryBackButton
						from={studioEntry}
						to="./items/list"
						params={{
							projectId: project.projectId,
						}}
					/>
					<SearchInput
						value={query}
						onValueChangeFn={setQueryFn}
						containerClassName="min-w-64 flex-1"
						className="h-10 min-h-10 w-full rounded-lg border border-control-border bg-[var(--ak-studio-background)] px-3 text-sm text-foreground outline-none placeholder:text-muted"
						placeholder={`Search influences... (${project.config.influences.length})`}
						data-ui="InfluenceSearch"
					/>
					{createButton}
				</header>
			}
			secondaryNavigation={
				<StudioSectionBar help={<StudioPageHelp {...influenceHelp} />}>
					<StudioSectionShortcutNavigation
						dataUi="InfluenceFilter"
						onChangeFn={setFilterFn}
						options={influenceFilters}
						value={filter}
					/>
				</StudioSectionBar>
			}
		>
			<div
				className="flex w-full min-w-0 flex-1 flex-col"
				data-ui="StudioInfluences"
			>
				{entries.length === 0 ? (
					<Status
						icon={project.config.influences.length === 0 ? Sparkles : SearchX}
						size="large"
						variant="flat"
						title={
							project.config.influences.length === 0
								? "No influences yet"
								: "No matching influences"
						}
						description={
							project.config.influences.length === 0
								? "Create your first Influence."
								: "Try a different search or filter."
						}
						action={project.config.influences.length === 0 ? createButton : undefined}
					/>
				) : (
					<ul
						className="ak-list grid gap-2"
						data-ui="InfluenceList"
					>
						{entries.map((entry) => (
							<li
								key={entry.uid}
								className="ak-list-row ak-list-row-interactive relative grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-4 p-4"
								data-ui="StudioInfluenceRow"
							>
								<Sparkles className="size-6 text-accent" />
								<div className="grid min-w-0 gap-1">
									<ButtonLink
										data-action={`open influence ${entry.uid}`}
										from={studioEntry}
										to="./influences/$influenceUid/detail"
										params={{
											projectId: project.projectId,
											influenceUid: entry.uid,
										}}
										className="min-h-0 w-fit max-w-full justify-start border-0 bg-transparent p-0 text-left shadow-none before:absolute before:inset-0 before:content-[''] hover:bg-transparent"
									>
										<span className="truncate">{entry.title}</span>
									</ButtonLink>
									<p className="text-sm text-muted">
										{readInfluenceChangeLabelFn(entry.modifier)}
										{" · "}
										{usesByUid.get(entry.uid)?.length ?? 0}{" "}
										{usesByUid.get(entry.uid)?.length === 1 ? "use" : "uses"}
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
