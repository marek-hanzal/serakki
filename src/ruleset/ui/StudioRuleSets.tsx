import { createClientOnlyFn } from "@tanstack/react-start";
import { ListChecks, ArrowRight, Plus, SearchX, Unplug } from "lucide-react";
import { useMemo, useState } from "react";
import { match } from "ts-pattern";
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

const ruleSetFilters = [
	{
		icon: ListChecks,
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

const ruleSetHelp = {
	title: "RuleSets",
	content: (
		<Markdown>
			{
				"**A RuleSet groups facts that must all hold together.** Its Rules are joined with **AND**. Give the group a name that explains what it means in your game.\n\nFor example, **Ready to bake** could require an oven nearby **and** enough flour. A Condition can then combine this RuleSet with other ways to meet the same goal.\n\n**All** shows the whole catalog. **Unused** shows RuleSets that no Condition currently refers to. Editing a shared RuleSet changes it for every Condition that uses it."
			}
		</Markdown>
	),
} satisfies StudioPageHelp.Content;

/** Lists the canonical RuleSet catalogue; search is local presentation state only. */
export const StudioRuleSets = createClientOnlyFn(() => {
	const project = useStudioProject();
	const studioEntry = useStudioEntry();
	const [query, setQueryFn] = useState("");
	const [filter, setFilterFn] = useState<"all" | "unused">("all");
	const usedRuleSetUids = useMemo(() => {
		const used = new Set<string>();
		for (const condition of project.config.conditions)
			for (const { ruleSetUid } of condition.ruleSets) used.add(ruleSetUid);
		return used;
	}, [
		project.config.conditions,
	]);
	const search = useDebouncedSearchQuery(query).trim();
	const searchFn = useMemo(
		() =>
			createFuzzySearchFn({
				candidates: [
					...project.config.ruleSets,
				]
					.sort(
						(left, right) =>
							left.title.localeCompare(right.title, undefined, {
								sensitivity: "base",
							}) || left.uid.localeCompare(right.uid),
					)
					.map((ruleSet) => ({
						value: ruleSet,
						terms: [
							ruleSet.title,
						],
						identityTerms: [
							ruleSet.uid,
						],
					})),
			}),
		[
			project.config.ruleSets,
		],
	);
	const entries = useMemo(
		() => searchFn(search).filter(({ uid }) => filter === "all" || !usedRuleSetUids.has(uid)),
		[
			searchFn,
			search,
			filter,
			usedRuleSetUids,
		],
	);
	const emptyState = match({
		total: project.config.ruleSets.length,
		filter,
		search,
	})
		.with(
			{
				total: 0,
			},
			() => ({
				icon: ListChecks,
				title: "No rulesets yet",
				description: "Create your first RuleSet.",
			}),
		)
		.with(
			{
				filter: "unused",
				search: "",
			},
			() => ({
				icon: SearchX,
				title: "No unused rulesets",
				description: "Every RuleSet is used by a Condition.",
			}),
		)
		.otherwise(() => ({
			icon: SearchX,
			title: "No matching rulesets",
			description: "Try another search or change the active filter.",
		}));
	const createButton = (
		<PrimaryButtonLink
			data-action="create ruleset"
			from={studioEntry}
			to="./rulesets/new"
			params={{
				projectId: project.projectId,
			}}
			className="h-10 min-h-10 gap-2 px-3 py-2 text-sm"
		>
			<Plus className="size-4" />
			New RuleSet
		</PrimaryButtonLink>
	);
	return (
		<StudioSectionPage
			fillContent={entries.length === 0}
			scrollRestorationId="studio-rulesets-list"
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
						placeholder={`Search rulesets... (${project.config.ruleSets.length})`}
						data-ui="RuleSetSearch"
					/>
					{createButton}
				</header>
			}
			secondaryNavigation={
				<StudioSectionBar help={<StudioPageHelp {...ruleSetHelp} />}>
					<StudioSectionShortcutNavigation
						dataUi="RuleSetFilter"
						onChangeFn={setFilterFn}
						options={ruleSetFilters}
						value={filter}
					/>
				</StudioSectionBar>
			}
		>
			<div
				className="flex w-full min-w-0 flex-1 flex-col"
				data-ui="StudioRuleSets"
			>
				{entries.length === 0 ? (
					<Status
						icon={emptyState.icon}
						size="large"
						variant="flat"
						title={emptyState.title}
						description={emptyState.description}
						action={project.config.ruleSets.length === 0 ? createButton : undefined}
					/>
				) : (
					<ul
						className="ak-list grid gap-2"
						data-ui="RuleSetList"
					>
						{entries.map((entry) => (
							<li
								key={entry.uid}
								className="ak-list-row ak-list-row-interactive relative grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-4 p-4"
								data-ui="StudioRuleSetRow"
							>
								<ListChecks className="size-6 text-accent" />
								<div className="grid min-w-0 gap-1">
									<ButtonLink
										data-action={`open ruleset ${entry.uid}`}
										from={studioEntry}
										to="./rulesets/$ruleSetUid/detail"
										params={{
											projectId: project.projectId,
											ruleSetUid: entry.uid,
										}}
										className="min-h-0 w-fit max-w-full justify-start border-0 bg-transparent p-0 text-left shadow-none before:absolute before:inset-0 before:content-[''] hover:bg-transparent"
									>
										<span className="truncate">{entry.title}</span>
									</ButtonLink>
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
