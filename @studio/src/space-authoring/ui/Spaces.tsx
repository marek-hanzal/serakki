import { SpaceHelp } from "~studio/space-authoring/ui/SpaceHelp";

import { useStudioEntry } from "~studio/studio-entry/ui/useStudioEntry";
import { createClientOnlyFn } from "@tanstack/react-start";
import { useSpacesController } from "~studio/space-authoring/ui/useSpacesController";
import { Plus, Map as MapIcon, PanelTopDashed, SearchX, ArrowRight, Copy } from "lucide-react";
import { StudioSectionPage } from "~studio/authoring-shell/ui/StudioSectionPage";
import { StudioHistoryBackButton } from "~studio/authoring-shell/ui/StudioHistoryBackButton";
import { StudioSectionBar } from "~studio/authoring-shell/ui/StudioSectionBar";
import { StudioSectionShortcutNavigation } from "~studio/authoring-shell/ui/StudioSectionShortcutNavigation";

import { ButtonLink } from "~studio/studio-control/ui/ButtonLink";
import { PrimaryButtonLink } from "~/primitive/ui/PrimaryButtonLink";
import { LinkButton } from "~/primitive/ui/LinkButton";
import { SearchInput } from "~/primitive/ui/SearchInput";
import { Status } from "~/primitive/ui/Status";
import { match } from "ts-pattern";

const spaceFilters = [
	{
		icon: MapIcon,
		label: "All",
		value: "all",
		shortcut: "a",
	},
	{
		icon: PanelTopDashed,
		label: "Unused",
		value: "unused",
		shortcut: "u",
	},
] as const;

export const Spaces = createClientOnlyFn(() => {
	const studioEntry = useStudioEntry();

	const {
		projectId,
		query,
		filter,
		spaces,
		spaceCount,
		copyPendingUid,
		copyError,
		copyFn,
		changeQueryFn,
		changeFilterFn,
	} = useSpacesController();
	const emptyState = match({
		hasSpaces: spaceCount > 0,
		unusedOnly: filter === "unused" && query.trim() === "",
	})
		.with(
			{
				hasSpaces: false,
			},
			() => ({
				icon: MapIcon,
				title: "No spaces yet",
				description: "Create a space to prepare a reusable board.",
				canCreate: true,
			}),
		)
		.with(
			{
				unusedOnly: true,
			},
			() => ({
				icon: SearchX,
				title: "No unused spaces",
				description: "Every space is in use.",
				canCreate: false,
			}),
		)
		.otherwise(() => ({
			icon: SearchX,
			title: "No matching spaces",
			description: "Try a different search.",
			canCreate: false,
		}));
	return (
		<StudioSectionPage
			header={
				<header className="flex min-w-0 flex-wrap items-center gap-2">
					<StudioHistoryBackButton
						from={studioEntry}
						to="./items/list"
						params={{
							projectId,
						}}
					/>
					<SearchInput
						value={query}
						onValueChangeFn={changeQueryFn}
						containerClassName="min-w-64 flex-1"
						className="h-10 min-h-10 w-full rounded-lg border border-control-border bg-[var(--ak-studio-background)] px-3 text-sm text-foreground outline-none placeholder:text-muted"
						data-ui="SpaceSearch"
						placeholder={`Search spaces... (${spaceCount})`}
					/>
					<PrimaryButtonLink
						data-action="create space"
						from={studioEntry}
						className="h-10 min-h-10 gap-2 px-3 py-2 text-sm"
						to="./spaces/new/$sectionId"
						params={{
							projectId,
							sectionId: "general",
						}}
					>
						<Plus className="size-4" />
						New space
					</PrimaryButtonLink>
				</header>
			}
			secondaryNavigation={
				<StudioSectionBar help={<SpaceHelp />}>
					<StudioSectionShortcutNavigation
						dataUi="SpaceFilter"
						onChangeFn={changeFilterFn}
						options={spaceFilters}
						value={filter}
					/>
				</StudioSectionBar>
			}
		>
			<div
				className="grid w-full gap-4"
				data-ui="Spaces"
			>
				{copyError === undefined ? null : <p className="text-danger">{copyError}</p>}
				{spaces.length === 0 ? (
					<Status
						icon={emptyState.icon}
						size="large"
						variant="flat"
						title={emptyState.title}
						description={emptyState.description}
						action={
							emptyState.canCreate ? (
								<PrimaryButtonLink
									data-action="create space"
									from={studioEntry}
									to="./spaces/new/$sectionId"
									params={{
										projectId,
										sectionId: "general",
									}}
								>
									<Plus className="mr-2 size-4" />
									New space
								</PrimaryButtonLink>
							) : undefined
						}
					/>
				) : (
					<ul
						className="ak-list grid gap-2"
						data-ui="SpaceList"
					>
						{spaces.map((space) => (
							<li
								key={space.uid}
								className="ak-list-row ak-list-row-interactive relative grid w-full min-h-0 grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-4 p-4 text-left"
							>
								<MapIcon className="size-6 text-accent" />
								<span className="grid min-w-0 gap-1">
									<ButtonLink
										data-action={`open space ${space.uid}`}
										from={studioEntry}
										className="min-h-0 w-fit max-w-full justify-start border-0 bg-transparent p-0 text-left shadow-none before:absolute before:inset-0 before:content-[''] hover:bg-transparent"
										to="./spaces/$spaceUid/detail/$sectionId"
										params={{
											projectId,
											spaceUid: space.uid,
											sectionId: "general",
										}}
									>
										<span className="truncate">{space.title}</span>
									</ButtonLink>
									<span className="pointer-events-none relative z-10 flex flex-wrap items-center gap-1.5 text-sm font-normal text-muted">
										<LinkButton
											data-action={`duplicate space ${space.uid}`}
											className="pointer-events-auto inline-flex items-center gap-1 text-sm"
											cursorIntent={
												copyPendingUid === undefined
													? undefined
													: "progress"
											}
											data-ui="SpaceListCopy"
											disabled={copyPendingUid !== undefined}
											onClick={() => void copyFn(space.uid)}
										>
											<Copy className="size-3.5" />
											Copy
										</LinkButton>
										<span>·</span>
										<span>
											{space.width} × {space.height}
										</span>
										<span>·</span>
										<span>{space.board.length} Items</span>
									</span>
								</span>
								<ArrowRight className="size-4 text-muted" />
							</li>
						))}
					</ul>
				)}
			</div>
		</StudioSectionPage>
	);
});
