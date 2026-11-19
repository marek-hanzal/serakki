import { createClientOnlyFn } from "@tanstack/react-start";
import { ArrowRight, CloudOff, CloudSun, Plus, SearchX } from "lucide-react";
import { useMemo, useState } from "react";
import { match } from "ts-pattern";
import { createFuzzySearchFn } from "~/fuzzy-search/fn/createFuzzySearchFn";
import type { IdSchema } from "~/game-value/schema/IdSchema";
import { AtmosphereHelp } from "~studio/atmosphere-authoring/ui/AtmosphereHelp";
import { readAtmosphereOutcomeReferencesFn } from "~studio/atmosphere/fn/readAtmosphereOutcomeReferencesFn";
import { readAtmosphereRuleReferencesFn } from "~studio/atmosphere/fn/readAtmosphereRuleReferencesFn";
import { useStudioProject } from "~studio/authoring-session/ui/useStudioProject";
import { StudioHistoryBackButton } from "~studio/authoring-shell/ui/StudioHistoryBackButton";
import { StudioPageHelp } from "~studio/authoring-shell/ui/StudioPageHelp";
import { StudioSectionBar } from "~studio/authoring-shell/ui/StudioSectionBar";
import { StudioSectionPage } from "~studio/authoring-shell/ui/StudioSectionPage";
import { StudioSectionShortcutNavigation } from "~studio/authoring-shell/ui/StudioSectionShortcutNavigation";
import { StudioFormSectionDivider } from "~studio/studio-control/ui/StudioFormSectionDivider";
import { useStudioEntry } from "~studio/studio-entry/ui/useStudioEntry";
import { ButtonLink } from "~studio/ui/ui/ButtonLink";
import { PrimaryButtonLink } from "~studio/ui/ui/PrimaryButtonLink";
import { SearchInput } from "~studio/ui/ui/SearchInput";
import { Status } from "~studio/ui/ui/Status";
import { useDebouncedSearchQuery } from "~studio/ui/ui/useDebouncedSearchQuery";

const atmosphereFilters = [
	{
		icon: CloudSun,
		label: "All",
		value: "all",
		shortcut: "a",
	},
	{
		icon: CloudOff,
		label: "Unused",
		value: "unused",
		shortcut: "u",
	},
] as const;

/** Projects the canonical Atmosphere catalog; search remains a local presentation choice. */
export const StudioAtmospheres = createClientOnlyFn(() => {
	const project = useStudioProject();
	const studioEntry = useStudioEntry();
	const [query, setQueryFn] = useState("");
	const [filter, setFilterFn] = useState<"all" | "unused">("all");
	const spaceCounts = useMemo(() => {
		const counts = new Map<IdSchema.Type, number>();
		for (const { atmosphereUid } of project.config.spaces ?? [])
			counts.set(atmosphereUid, (counts.get(atmosphereUid) ?? 0) + 1);
		return counts;
	}, [
		project.config.spaces,
	]);
	const search = useDebouncedSearchQuery(query).trim();
	const referenceCounts = useMemo(
		() =>
			new Map(
				project.config.atmospheres.map(({ uid }) => [
					uid,
					{
						rules: readAtmosphereRuleReferencesFn(project.config, uid).length,
						outcomes: readAtmosphereOutcomeReferencesFn(project.config, uid).length,
					},
				]),
			),
		[
			project.config,
		],
	);
	const searchFn = useMemo(
		() =>
			createFuzzySearchFn({
				candidates: project.config.atmospheres.map((atmosphere) => ({
					value: atmosphere,
					terms: [
						atmosphere.title,
					],
					identityTerms: [
						atmosphere.uid,
					],
				})),
			}),
		[
			project.config.atmospheres,
		],
	);
	const atmospheres = useMemo(
		() =>
			searchFn(search).filter(
				({ uid }) =>
					filter === "all" ||
					(!spaceCounts.has(uid) &&
						referenceCounts.get(uid)?.rules === 0 &&
						referenceCounts.get(uid)?.outcomes === 0),
			),
		[
			searchFn,
			search,
			filter,
			spaceCounts,
			referenceCounts,
		],
	);
	const emptyState = match({
		hasAtmospheres: project.config.atmospheres.length > 0,
		unusedOnly: filter === "unused" && search === "",
	})
		.with(
			{
				hasAtmospheres: false,
			},
			() => ({
				icon: CloudSun,
				title: "No atmospheres yet",
				description: "Create an atmosphere, then assign it to a Space.",
			}),
		)
		.with(
			{
				unusedOnly: true,
			},
			() => ({
				icon: SearchX,
				title: "No unused atmospheres",
				description: "Every Atmosphere is used by a Space, Outcome or Rule.",
			}),
		)
		.otherwise(() => ({
			icon: SearchX,
			title: "No matching atmospheres",
			description: "Try a different search.",
		}));
	return (
		<StudioSectionPage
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
						placeholder={`Search atmospheres... (${project.config.atmospheres.length})`}
						data-ui="AtmosphereSearch"
					/>
					<PrimaryButtonLink
						data-action="create atmosphere"
						from={studioEntry}
						to="./atmospheres/new"
						params={{
							projectId: project.projectId,
						}}
						className="h-10 min-h-10 gap-2 px-3 py-2 text-sm"
					>
						<Plus className="size-4" />
						New atmosphere
					</PrimaryButtonLink>
				</header>
			}
			secondaryNavigation={
				<StudioSectionBar help={<StudioPageHelp {...AtmosphereHelp} />}>
					<StudioSectionShortcutNavigation
						dataUi="AtmosphereFilter"
						onChangeFn={setFilterFn}
						options={atmosphereFilters}
						value={filter}
					/>
				</StudioSectionBar>
			}
		>
			<div
				className="grid w-full gap-4"
				data-ui="StudioAtmospheres"
			>
				<StudioFormSectionDivider title="Atmospheres" />
				{atmospheres.length === 0 ? (
					<Status
						icon={emptyState.icon}
						size="large"
						variant="flat"
						title={emptyState.title}
						description={emptyState.description}
					/>
				) : (
					<ul
						className="ak-list grid gap-2"
						data-ui="AtmosphereList"
					>
						{atmospheres.map((atmosphere) => (
							<li key={atmosphere.uid}>
								<ButtonLink
									data-action={`open atmosphere ${atmosphere.uid}`}
									from={studioEntry}
									to="./atmospheres/$atmosphereUid/detail"
									params={{
										projectId: project.projectId,
										atmosphereUid: atmosphere.uid,
									}}
									className="ak-list-row ak-list-row-interactive flex w-full justify-start gap-4 p-4 text-left"
								>
									<CloudSun className="size-6 shrink-0 text-accent" />
									<span className="grid min-w-0 flex-1 gap-1">
										<span className="truncate font-semibold">
											{atmosphere.title}
										</span>
										<span className="flex items-center gap-1.5 text-sm font-normal text-muted">
											<span>
												{match(atmosphere.lighting.phases.length)
													.with(0, () => "Off")
													.with(1, () => "All day")
													.otherwise((count) => `${count} phases`)}
											</span>
											<span>·</span>
											<span>
												{spaceCounts.get(atmosphere.uid) ?? 0} Spaces
												{` · ${referenceCounts.get(atmosphere.uid)?.outcomes ?? 0} Outcomes`}
												{` · ${referenceCounts.get(atmosphere.uid)?.rules ?? 0} Rules`}
											</span>
										</span>
									</span>
									<ArrowRight className="size-4 text-muted" />
								</ButtonLink>
							</li>
						))}
					</ul>
				)}
			</div>
		</StudioSectionPage>
	);
});
