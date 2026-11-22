import { SpaceHelp } from "~studio/space-authoring/ui/SpaceHelp";

import { createClientOnlyFn } from "@tanstack/react-start";
import { useSpacesController } from "~studio/space-authoring/ui/useSpacesController";
import { Map as MapIcon, PanelTopDashed, SearchX, ArrowRight, Copy } from "lucide-react";
import { StudioCatalogPage } from "~studio/authoring-shell/ui/StudioCatalogPage";
import { StudioHistoryBackButton } from "~studio/authoring-shell/ui/StudioHistoryBackButton";
import { StudioSectionBar } from "~studio/authoring-shell/ui/StudioSectionBar";
import { StudioSectionShortcutNavigation } from "~studio/authoring-shell/ui/StudioSectionShortcutNavigation";

import { ButtonLink } from "~studio/studio-control/ui/ButtonLink";
import { LinkButton } from "~/primitive/ui/LinkButton";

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
	const {
		projectId,
		search,
		filter,
		spaces,
		spaceCount,
		copyPendingUid,
		copyError,
		copyFn,
		changeFilterFn,
	} = useSpacesController();
	return (
		<StudioCatalogPage
			dataUi="Spaces"
			title="Spaces"
			entity="space"
			icon={MapIcon}
			count={spaceCount}
			matchCount={spaces.length}
			search={search}
			emptyDescription="Create a space to prepare a reusable board."
			filterEmpty={
				filter === "all"
					? undefined
					: {
							icon: SearchX,
							title: "No unused spaces",
							description: "Every space is in use.",
						}
			}
			back={
				<StudioHistoryBackButton
					to="/studio/$projectId/items/list"
					params={{
						projectId,
					}}
				/>
			}
			create={{
				"data-action": "create space",
				to: "/studio/$projectId/spaces/new/$sectionId",
				params: {
					projectId,
					sectionId: "general",
				},
			}}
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
			{copyError === undefined ? null : <p className="text-danger">{copyError}</p>}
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
								className="min-h-0 w-fit max-w-full justify-start border-0 bg-transparent p-0 text-left shadow-none before:absolute before:inset-0 before:content-[''] hover:bg-transparent"
								to="/studio/$projectId/spaces/$spaceUid/detail/$sectionId"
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
										copyPendingUid === undefined ? undefined : "progress"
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
		</StudioCatalogPage>
	);
});
