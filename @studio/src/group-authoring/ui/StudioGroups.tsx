import type { z } from "zod";
import type { GroupSchema } from "~/group/schema/GroupSchema";
import { StudioVirtualCollection } from "~studio/studio-control/ui/StudioVirtualCollection";
import { createClientOnlyFn } from "@tanstack/react-start";
import { ArrowRight, Tags, Plus } from "lucide-react";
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

const readGroupUidFn = (group: z.infer<typeof GroupSchema>) => group.uid;

/** Global Group identities own member editing; Items only choose their own membership. */
export const StudioGroups = createClientOnlyFn(() => {
	const project = useStudioProject();
	const studioEntry = useStudioEntry();
	const [query, setQueryFn] = useState("");
	const search = useDebouncedSearchQuery(query).trim();
	const searchFn = useMemo(
		() =>
			createFuzzySearchFn({
				candidates: project.config.groups.map((group) => ({
					value: group,
					terms: [
						group.title,
					],
					identityTerms: [
						group.uid,
					],
				})),
			}),
		[
			project.config.groups,
		],
	);
	const groups = searchFn(search);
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
					<StudioSectionTitle section="Groups" />
					<SearchInput
						value={query}
						onValueChangeFn={setQueryFn}
						containerClassName="min-w-64 flex-1"
						placeholder={`Search groups... (${project.config.groups.length})`}
					/>
					<PrimaryButtonLink
						data-action="create group"
						from={studioEntry}
						to="./groups/new"
						params={{
							projectId: project.projectId,
						}}
					>
						<Plus className="size-4" />
						New group
					</PrimaryButtonLink>
				</header>
			}
		>
			<div
				className="grid w-full gap-4"
				data-ui="StudioGroups"
			>
				{groups.length === 0 ? (
					<Status
						icon={Tags}
						variant="flat"
						title={
							project.config.groups.length === 0
								? "No groups yet"
								: "No matching groups"
						}
					/>
				) : (
					<div className="ak-list">
						<StudioVirtualCollection
							items={groups}
							itemKeyFn={readGroupUidFn}
							estimatedRowHeight={80}
							gapRem={0}
							renderItemFn={(group) => (
								<ButtonLink
									data-action={`open group ${group.uid}`}
									from={studioEntry}
									to="./groups/$groupUid/detail"
									params={{
										projectId: project.projectId,
										groupUid: group.uid,
									}}
									className="ak-list-row ak-list-row-interactive flex w-full justify-start gap-4 p-4 text-left"
								>
									<Tags className="size-6 shrink-0 text-accent" />
									<span className="grid min-w-0 flex-1 gap-1">
										<span className="font-semibold">{group.title}</span>
									</span>
									<ArrowRight className="size-4 text-muted" />
								</ButtonLink>
							)}
						/>
					</div>
				)}
			</div>
		</StudioSectionPage>
	);
});
