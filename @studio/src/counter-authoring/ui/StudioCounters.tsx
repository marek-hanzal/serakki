import { createClientOnlyFn } from "@tanstack/react-start";
import { ArrowRight, Gauge, Plus } from "lucide-react";
import { useMemo, useState } from "react";
import { createFuzzySearchFn } from "~/fuzzy-search/fn/createFuzzySearchFn";
import { useDebouncedSearchQuery } from "~/primitive/ui/useDebouncedSearchQuery";
import { useStudioProject } from "~studio/authoring-session/ui/useStudioProject";
import { StudioHistoryBackButton } from "~studio/authoring-shell/ui/StudioHistoryBackButton";
import { StudioSectionPage } from "~studio/authoring-shell/ui/StudioSectionPage";
import { StudioSectionTitle } from "~studio/authoring-shell/ui/StudioSectionTitle";
import { useStudioEntry } from "~studio/studio-entry/ui/useStudioEntry";
import { ButtonLink } from "~studio/studio-control/ui/ButtonLink";
import { PrimaryButtonLink } from "~/primitive/ui/PrimaryButtonLink";
import { SearchInput } from "~/primitive/ui/SearchInput";
import { Status } from "~/primitive/ui/Status";

/** The primary Counter catalogue owns identities; Items choose their initial equipment separately. */
export const StudioCounters = createClientOnlyFn(() => {
	const project = useStudioProject();
	const studioEntry = useStudioEntry();
	const [query, setQueryFn] = useState("");
	const search = useDebouncedSearchQuery(query).trim();
	const searchFn = useMemo(
		() =>
			createFuzzySearchFn({
				candidates: project.config.counters.map((counter) => ({
					value: counter,
					terms: [
						counter.title,
					],
					identityTerms: [
						counter.uid,
					],
				})),
			}),
		[
			project.config.counters,
		],
	);
	const counters = searchFn(search);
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
					<StudioSectionTitle section="Counters" />
					<SearchInput
						value={query}
						onValueChangeFn={setQueryFn}
						containerClassName="min-w-64 flex-1"
						placeholder={`Search counters... (${project.config.counters.length})`}
					/>
					<PrimaryButtonLink
						data-action="create counter"
						from={studioEntry}
						to="./counters/new"
						params={{
							projectId: project.projectId,
						}}
					>
						<Plus className="size-4" />
						New counter
					</PrimaryButtonLink>
				</header>
			}
		>
			<div
				className="grid w-full gap-4"
				data-ui="StudioCounters"
			>
				{counters.length === 0 ? (
					<Status
						icon={Gauge}
						variant="flat"
						title={
							project.config.counters.length === 0
								? "No counters yet"
								: "No matching counters"
						}
					/>
				) : (
					<ul className="ak-list grid gap-2">
						{counters.map((counter) => (
							<li key={counter.uid}>
								<ButtonLink
									data-action={`open counter ${counter.uid}`}
									from={studioEntry}
									to="./counters/$counterUid/detail"
									params={{
										projectId: project.projectId,
										counterUid: counter.uid,
									}}
									className="ak-list-row ak-list-row-interactive flex w-full justify-start gap-4 p-4 text-left"
								>
									<Gauge className="size-6 shrink-0 text-accent" />
									<span className="grid min-w-0 flex-1 gap-1">
										<span className="font-semibold">{counter.title}</span>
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
