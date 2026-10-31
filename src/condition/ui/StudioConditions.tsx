import { createClientOnlyFn } from "@tanstack/react-start";
import { GitBranch, ArrowRight, Plus, SearchX, Unplug } from "lucide-react";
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
import { readConditionUsesFn } from "~/condition/fn/readConditionUsesFn";
import { createFuzzySearchFn } from "~/fuzzy-search/fn/createFuzzySearchFn";
import { useDebouncedSearchQuery } from "~/ui/ui/useDebouncedSearchQuery";

const conditionFilters = [
	{
		icon: GitBranch,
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

const conditionHelp = {
	title: "Conditions",
	content: (
		<Markdown>
			{
				"**A Condition gives a group of alternatives one name.** Its RuleSets are joined with **OR**: any one of them can satisfy the Condition. The Rules inside each RuleSet still all need to hold together.\n\nFor example, **Can dry herbs** might accept **Warm sun** or **Lit kiln**. You can reuse that Condition without describing both alternatives again.\n\n**All** shows the whole catalog. **Unused** shows Conditions with no references from Lines, Outcome tables or Influences. Each direct Line use, each Outcome table and each Influence counts once, even when it selects the same Condition in several places."
			}
		</Markdown>
	),
} satisfies StudioPageHelp.Content;

/** Lists the canonical Condition catalogue; search is local presentation state only. */
export const StudioConditions = createClientOnlyFn(() => {
	const project = useStudioProject();
	const studioEntry = useStudioEntry();
	const [query, setQueryFn] = useState("");
	const [filter, setFilterFn] = useState<"all" | "unused">("all");
	const uses = useMemo(
		() =>
			new Map(
				project.config.conditions.map(({ uid }) => [
					uid,
					readConditionUsesFn(uid, project.config),
				]),
			),
		[
			project.config,
		],
	);
	const search = useDebouncedSearchQuery(query).trim();
	const searchFn = useMemo(
		() =>
			createFuzzySearchFn({
				candidates: [
					...project.config.conditions,
				]
					.sort(
						(left, right) =>
							left.title.localeCompare(right.title, undefined, {
								sensitivity: "base",
							}) || left.uid.localeCompare(right.uid),
					)
					.map((condition) => ({
						value: condition,
						terms: [
							condition.title,
						],
						identityTerms: [
							condition.uid,
						],
					})),
			}),
		[
			project.config.conditions,
		],
	);
	const entries = useMemo(
		() => searchFn(search).filter(({ uid }) => filter === "all" || uses.get(uid)?.length === 0),
		[
			searchFn,
			search,
			filter,
			uses,
		],
	);
	const emptyState = match({
		total: project.config.conditions.length,
		filter,
		search,
	})
		.with(
			{
				total: 0,
			},
			() => ({
				icon: GitBranch,
				title: "No conditions yet",
				description: "Create your first Condition.",
			}),
		)
		.with(
			{
				filter: "unused",
				search: "",
			},
			() => ({
				icon: SearchX,
				title: "No unused conditions",
				description: "Every Condition is used by a Line, Outcome table or Influence.",
			}),
		)
		.otherwise(() => ({
			icon: SearchX,
			title: "No matching conditions",
			description: "Try another search or change the active filter.",
		}));
	const createButton = (
		<PrimaryButtonLink
			data-action="create condition"
			from={studioEntry}
			to="./conditions/new"
			params={{
				projectId: project.projectId,
			}}
			className="h-10 min-h-10 gap-2 px-3 py-2 text-sm"
		>
			<Plus className="size-4" />
			New Condition
		</PrimaryButtonLink>
	);
	return (
		<StudioSectionPage
			fillContent={entries.length === 0}
			scrollRestorationId="studio-conditions-list"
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
						placeholder={`Search conditions... (${project.config.conditions.length})`}
						data-ui="ConditionSearch"
					/>
					{createButton}
				</header>
			}
			secondaryNavigation={
				<StudioSectionBar help={<StudioPageHelp {...conditionHelp} />}>
					<StudioSectionShortcutNavigation
						dataUi="ConditionFilter"
						onChangeFn={setFilterFn}
						options={conditionFilters}
						value={filter}
					/>
				</StudioSectionBar>
			}
		>
			<div
				className="flex w-full min-w-0 flex-1 flex-col"
				data-ui="StudioConditions"
			>
				{entries.length === 0 ? (
					<Status
						icon={emptyState.icon}
						size="large"
						variant="flat"
						title={emptyState.title}
						description={emptyState.description}
						action={project.config.conditions.length === 0 ? createButton : undefined}
					/>
				) : (
					<ul
						className="ak-list grid gap-2"
						data-ui="ConditionList"
					>
						{entries.map((entry) => (
							<li
								key={entry.uid}
								className="ak-list-row ak-list-row-interactive relative grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-4 p-4"
								data-ui="StudioConditionRow"
							>
								<GitBranch className="size-6 text-accent" />
								<div className="grid min-w-0 gap-1">
									<ButtonLink
										data-action={`open condition ${entry.uid}`}
										from={studioEntry}
										to="./conditions/$conditionUid/detail"
										params={{
											projectId: project.projectId,
											conditionUid: entry.uid,
										}}
										className="min-h-0 w-fit max-w-full justify-start border-0 bg-transparent p-0 text-left shadow-none before:absolute before:inset-0 before:content-[''] hover:bg-transparent"
									>
										<span className="truncate">{entry.title}</span>
									</ButtonLink>
									<p className="text-sm text-muted">
										{`${entry.ruleSets.length} ${entry.ruleSets.length === 1 ? "RuleSet" : "RuleSets"}`}{" "}
										· {uses.get(entry.uid)?.length ?? 0}{" "}
										{uses.get(entry.uid)?.length === 1 ? "use" : "uses"}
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
