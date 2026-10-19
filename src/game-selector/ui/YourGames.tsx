import { useMatchRoute } from "@tanstack/react-router";
import {
	FileJson2,
	FilePlus2,
	PackageOpen,
	RefreshCw,
	FolderKanban,
	ArrowUp,
	type LucideIcon,
} from "lucide-react";
import { type ReactNode, useState } from "react";
import { motion } from "motion/react";

import { SerakkiBuild } from "~/application-build/constant/SerakkiBuild";
import { readDataUiFn } from "~/ui/fn/readDataUiFn";
import { useYourGamesProjectDialogsController } from "~/game-selector/ui/useYourGamesProjectDialogsController";
import { ProjectDeleteDialog } from "~/project-authoring/ui/ProjectDeleteDialog";
import { YourGamesList } from "~/game-selector/ui/YourGamesList";
import { useGameDirectorySelectorActions } from "~/game-selector/ui/useGameDirectorySelectorActions";
import { BackButton } from "~/ui/ui/BackButton";
import { Button } from "~/ui/ui/Button";
import { LinkButton } from "~/ui/ui/LinkButton";
import { Scrollable } from "~/ui/ui/Scrollable";
import { LauncherPageLayout } from "~/launcher/ui/LauncherPageLayout";
import { ProjectCreateDialog } from "~/project-authoring/ui/ProjectCreateDialog";
import { useProjectCatalogActions } from "~/project-authoring/ui/useProjectCatalogActions";
import { Mx } from "~/translation/ui/Mx";
import { Status } from "~/ui/ui/Status";
import { Tx } from "~/translation/ui/Tx";
import { useSectionShortcuts } from "~/ui/ui/useSectionShortcuts";

type Collection = "games" | "projects";

const GameCatalogPanel = ({
	active,
	collection,
	blocked,
	onSelectFn,
	children,
}: {
	readonly active: boolean;
	readonly collection: Collection;
	readonly blocked: boolean;
	readonly onSelectFn: () => void;
	readonly children: ReactNode;
}) => (
	<section
		className="absolute inset-x-0 top-0 bottom-14 flex min-h-0 flex-col rounded-4xl border border-line bg-surface p-[var(--ak-panel-padding)] shadow-panel transition-[translate,scale,background-color] duration-[300ms,300ms,180ms] ease-[ease] data-[ui-active=true]:z-2 data-[ui-active=false]:z-1 data-[ui-active=false]:translate-y-14 data-[ui-active=false]:scale-x-96 data-[ui-active=false]:p-0 data-[ui-active=false]:hover:translate-y-13 data-[ui-active=false]:hover:scale-x-97 data-[ui-active=false]:hover:bg-surface-raised"
		{...readDataUiFn({
			dataUi: "YourGamesPanel",
			state: {
				active,
				collection,
			},
		})}
	>
		{active ? (
			children
		) : (
			<button
				data-action={collection === "projects" ? "show editor projects" : "show my games"}
				type="button"
				disabled={blocked}
				className="absolute inset-x-0 bottom-0 flex h-14 cursor-pointer items-center justify-center gap-2.5 rounded-[inherit] border-0 bg-transparent p-0 text-sm font-semibold text-accent"
				data-ui="YourGamesPanelSwitch"
				onClick={onSelectFn}
			>
				{collection === "projects" ? (
					<FolderKanban className="size-5" />
				) : (
					<PackageOpen className="size-5" />
				)}
				<Tx label={collection === "projects" ? "Editor projects" : "My Games"} />
				<span className="text-xs text-subtle">{collection === "projects" ? "E" : "G"}</span>
				<ArrowUp className="size-4" />
			</button>
		)}
	</section>
);

const CatalogActionCard = ({
	action,
	icon,
	title,
	description,
	blocked,
	dataUi,
	onClickFn,
}: {
	readonly action: string;
	readonly icon: LucideIcon;
	readonly title: ReactNode;
	readonly description: ReactNode;
	readonly blocked: boolean;
	readonly dataUi: string;
	readonly onClickFn: () => void;
}) => {
	const Icon = icon;
	return (
		<motion.div
			layout="position"
			initial={false}
			transition={{
				layout: {
					duration: 0.45,
					ease: [
						0.22,
						1,
						0.36,
						1,
					],
				},
			}}
			className="min-w-0"
			data-ui="YourGamesActionCard"
		>
			<Button
				data-action={action}
				className="h-full min-h-68 w-full flex-col gap-3 rounded-2xl border border-dashed border-line-strong bg-[color-mix(in_srgb,var(--ak-accent)_4%,var(--ak-surface))] shadow-none enabled:hover:border-accent enabled:hover:bg-[color-mix(in_srgb,var(--ak-accent)_10%,var(--ak-surface))]"
				disabled={blocked}
				cursorIntent={blocked ? "progress" : undefined}
				data-ui={dataUi}
				onClick={onClickFn}
			>
				<Icon className="size-10 text-accent" />
				<span className="text-lg">{title}</span>
				<span className="max-w-56 text-xs font-medium text-muted">{description}</span>
			</Button>
		</motion.div>
	);
};

/** Owns launcher actions around independent installed-game and Editor-project panels. */
export const YourGames = () => {
	const matchRouteFn = useMatchRoute();
	const openingProject = matchRouteFn({
		to: "/desktop/studio/$projectId",
		pending: true,
		fuzzy: true,
		includeSearch: false,
	});
	const [collection, setCollectionFn] = useState<Collection>("games");
	const projectActions = useProjectCatalogActions();
	const dialogs = useYourGamesProjectDialogsController({
		error: projectActions.error,
		readProjectBlockedFn: projectActions.readBlockedFn,
		createProjectFn: projectActions.createProjectFn,
		deleteProjectFn: projectActions.deleteProjectFn,
	});
	const actions = useGameDirectorySelectorActions({
		externallyBlocked: projectActions.blocked || dialogs.open,
		readExternallyBlockedFn: dialogs.readBlockedFn,
	});
	const blocked = actions.blocked;
	useSectionShortcuts({
		enabled: !blocked,
		options: [
			{
				shortcut: "g",
				collection: "games",
			},
			{
				shortcut: "e",
				collection: "projects",
			},
		] as const,
		onSelectFn: (option) => {
			if (!actions.readBlockedFn()) setCollectionFn(option.collection);
		},
	});
	const visibleProjects = projectActions.projects.filter((candidate) =>
		candidate.type === "invalid"
			? !projectActions.dismissedProjectRoots.has(candidate.root)
			: !projectActions.deletedProjectIds.has(candidate.project.projectId),
	);

	const editorAvailable = SerakkiBuild.mode === "game";
	const activeContent = (
		<>
			<header className="mb-5 flex shrink-0 items-center justify-between gap-4">
				<h1 className="text-2xl font-semibold">
					<Tx label={collection === "games" ? "My Games" : "Editor projects"} />
				</h1>
				{collection === "games" || editorAvailable ? (
					<div className="flex items-center gap-4 text-sm">
						<LinkButton
							data-action={`refresh ${collection}`}
							disabled={blocked}
							cursorIntent={blocked ? "progress" : undefined}
							className="inline-flex items-center gap-1.5"
							onClick={
								collection === "games"
									? actions.refreshGamesFn
									: () => {
											if (!actions.readBlockedFn())
												projectActions.refreshProjectsFn();
										}
							}
						>
							<RefreshCw className="size-4" />
							<Tx label="Refresh" />
						</LinkButton>
					</div>
				) : null}
			</header>
			{actions.actionError === undefined ? null : (
				<p className="mb-3 text-sm text-danger">{String(actions.actionError)}</p>
			)}
			{collection === "projects" && editorAvailable ? (
				<>
					{projectActions.error === undefined ? null : (
						<p className="mb-3 text-sm text-danger">{String(projectActions.error)}</p>
					)}
					{projectActions.projectRefreshError === undefined ? null : (
						<p className="mb-3 text-sm text-danger">
							<Tx label="Recent projects could not be refreshed." />
						</p>
					)}
					{projectActions.projectCatalogError === undefined ? null : (
						<p className="mb-3 text-sm text-danger">
							<Tx label="Editor projects could not be loaded." />{" "}
							{String(projectActions.projectCatalogError)}
						</p>
					)}
				</>
			) : null}
			{collection === "projects" && !editorAvailable ? (
				<Status
					dataUi="YourGamesEditorStatus"
					icon={FolderKanban}
					size="large"
					variant="flat"
					title={<Tx label="Available in full Serakki" />}
					description={<Mx label="My Games Editor description" />}
				/>
			) : (
				<Scrollable
					className="min-h-0 flex-1 overflow-x-hidden"
					data-ui="YourGamesRowsScroll"
				>
					<YourGamesList
						openingProjectId={openingProject ? openingProject.projectId : undefined}
						collection={collection}
						blocked={blocked}
						readBlockedFn={actions.readBlockedFn}
						projects={visibleProjects}
						state={actions.state}
						importCard={actions.importCard}
						actionCards={
							collection === "games" ? (
								actions.canImport && (
									<CatalogActionCard
										action="import game"
										icon={PackageOpen}
										title={<Tx label="Add a game" />}
										description={<Tx label="My Games import description" />}
										blocked={blocked}
										dataUi="YourGamesGameDirectoryImport"
										onClickFn={() => void actions.uploadFn()}
									/>
								)
							) : (
								<>
									<CatalogActionCard
										action="create project"
										icon={FilePlus2}
										title={<Tx label="Make a new game" />}
										description={<Tx label="My Games create description" />}
										blocked={blocked}
										dataUi="YourGamesProjectCreateOpen"
										onClickFn={() =>
											dialogs.openCreateFn(actions.readBlockedFn)
										}
									/>
									{projectActions.importJsonDirectoryFn === undefined ? null : (
										<CatalogActionCard
											action="open project folder"
											icon={FileJson2}
											title={<Tx label="Open your project" />}
											description={<Tx label="My Games open description" />}
											blocked={blocked}
											dataUi="YourGamesOpenProjectFolder"
											onClickFn={() => {
												if (!actions.readBlockedFn())
													projectActions.importJsonDirectoryFn?.();
											}}
										/>
									)}
								</>
							)
						}
						onDeleteProjectFn={(candidate) =>
							dialogs.openDeleteFn(candidate, actions.readBlockedFn)
						}
						onDismissInvalidProjectFn={
							projectActions.dismissInvalidProjectFn === undefined
								? undefined
								: (root) => {
										if (!actions.readBlockedFn())
											projectActions.dismissInvalidProjectFn?.(root);
									}
						}
						onOpenProjectFolderFn={
							projectActions.openProjectFolderFn === undefined
								? undefined
								: (root) => {
										if (!actions.readBlockedFn())
											projectActions.openProjectFolderFn?.(root);
									}
						}
						onRemoveGameDirectoryFn={actions.removeGameDirectoryFn}
					/>
				</Scrollable>
			)}
		</>
	);

	return (
		<LauncherPageLayout page="games">
			<div
				className="flex h-full min-h-0 flex-col gap-4"
				data-ui="GameDirectorySelector"
			>
				<div
					className="relative min-h-0 flex-1 pb-14"
					data-ui="YourGamesDeck"
				>
					{(
						[
							"games",
							"projects",
						] as const
					).map((panel) => (
						<GameCatalogPanel
							key={panel}
							active={collection === panel}
							collection={panel}
							blocked={blocked}
							onSelectFn={() => {
								if (!actions.readBlockedFn()) setCollectionFn(panel);
							}}
						>
							{activeContent}
						</GameCatalogPanel>
					))}
				</div>
				<footer className="flex shrink-0 justify-center">
					<BackButton
						cursorIntent={blocked ? "progress" : undefined}
						disabled={blocked}
						onClick={actions.requestMainMenuFn}
					>
						<Tx label="Back" />
					</BackButton>
				</footer>
			</div>
			{dialogs.createDialog === null ? null : (
				<ProjectCreateDialog
					error={dialogs.createDialog.error}
					pending={dialogs.createDialog.pending}
					onCancelFn={dialogs.createDialog.onCancelFn}
					onCreateFn={dialogs.createDialog.onCreateFn}
				/>
			)}
			{dialogs.deleteDialog === null ? null : (
				<ProjectDeleteDialog
					error={dialogs.deleteDialog.error}
					ownership={dialogs.deleteDialog.candidate.ownership}
					pending={dialogs.deleteDialog.pending}
					project={dialogs.deleteDialog.candidate.project}
					onCancelFn={dialogs.deleteDialog.onCancelFn}
					onConfirmFn={dialogs.deleteDialog.onConfirmFn}
				/>
			)}
		</LauncherPageLayout>
	);
};
