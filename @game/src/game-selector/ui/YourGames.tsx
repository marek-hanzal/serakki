import { useGameTranslation } from "~/game-language/ui/useGameTranslation";
import { MenuStyle } from "~/ui/constant/MenuStyle";
import { Markdown } from "~/ui/ui/Markdown";
import { useMatchRoute } from "@tanstack/react-router";
import {
	ArrowLeft,
	FileJson2,
	FilePlus2,
	PackageOpen,
	RefreshCw,
	FolderKanban,
	Library,
} from "lucide-react";
import { motion } from "motion/react";

import { SerakkiBuild } from "~/application-build/constant/SerakkiBuild";
import { readDataUiFn } from "~/ui/fn/readDataUiFn";
import { useProjectCatalogDialogsController } from "~/project-authoring/ui/useProjectCatalogDialogsController";
import { ProjectDeleteDialog } from "~/project-authoring/ui/ProjectDeleteDialog";
import { YourGamesList } from "~/game-selector/ui/YourGamesList";
import { useGameDirectorySelectorActions } from "~/game-selector/ui/useGameDirectorySelectorActions";
import { PrimaryButton } from "~/ui/ui/PrimaryButton";
import { LinkButton } from "~/ui/ui/LinkButton";
import { Scrollable } from "~/ui/ui/Scrollable";
import { LauncherPageLayout } from "~/launcher/ui/LauncherPageLayout";
import { LauncherHero } from "~/launcher/ui/LauncherHero";
import { ProjectCreateDialog } from "~/project-authoring/ui/ProjectCreateDialog";
import { useProjectCatalogActions } from "~/project-authoring/ui/useProjectCatalogActions";
import { Status } from "~/ui/ui/Status";
import { useYourGamesCollectionController } from "~/game-selector/ui/useYourGamesCollectionController";

const CollectionTab = ({
	active,
	collection,
	blocked,
	onSelectFn,
}: {
	readonly active: boolean;
	readonly collection: useYourGamesCollectionController.Collection;
	readonly blocked: boolean;
	readonly onSelectFn: () => void;
}) => {
	const { translate } = useGameTranslation();
	const Icon = collection === "projects" ? FolderKanban : Library;
	return (
		<LinkButton
			data-action={collection === "projects" ? "show studio projects" : "show my games"}
			disabled={blocked}
			cursorIntent={blocked ? "progress" : undefined}
			className={`${MenuStyle.action} data-[ui-active=true]:bg-accent/10 data-[ui-active=true]:text-accent`}
			onClick={onSelectFn}
			{...readDataUiFn({
				dataUi: active ? "YourGamesPanelSelected" : "YourGamesPanelSwitch",
				state: {
					active,
					collection,
				},
			})}
		>
			<Icon className="size-5 shrink-0" />
			<span className="min-w-0 flex-1 text-left">
				{collection === "projects" ? translate("Studio projects") : translate("My Games")}
			</span>
			<span className="text-xs text-subtle">{collection === "projects" ? "E" : "G"}</span>
		</LinkButton>
	);
};

/** Owns launcher actions around independent installed-game and Studio-project collections. */
export const YourGames = ({
	initialCollection,
}: {
	readonly initialCollection?: useYourGamesCollectionController.Collection;
}) => {
	const { translate } = useGameTranslation();
	const matchRouteFn = useMatchRoute();
	const openingProject = matchRouteFn({
		to: "/desktop/studio/$projectId",
		pending: true,
		fuzzy: true,
		includeSearch: false,
	});
	const projectActions = useProjectCatalogActions();
	const dialogs = useProjectCatalogDialogsController({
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
	const controls = useYourGamesCollectionController({
		initialCollection,
		blocked,
		readBlockedFn: actions.readBlockedFn,
		refreshGamesFn: actions.refreshGamesFn,
		refreshProjectsFn: projectActions.refreshProjectsFn,
		uploadFn: actions.uploadFn,
		removeGameDirectoryFn: actions.removeGameDirectoryFn,
		importJsonDirectoryFn: projectActions.importJsonDirectoryFn,
		dismissInvalidProjectFn: projectActions.dismissInvalidProjectFn,
		openProjectFolderFn: projectActions.openProjectFolderFn,
	});
	const collection = controls.collection;
	const visibleProjects = projectActions.projects.filter((candidate) =>
		candidate.type === "invalid"
			? !projectActions.dismissedProjectRoots.has(candidate.root)
			: !projectActions.deletedProjectIds.has(candidate.project.projectId),
	);
	const studioAvailable = SerakkiBuild.mode === "game";
	const unavailableCollection = collection === "projects" && !studioAvailable;

	return (
		<LauncherPageLayout
			page="games"
			foregroundOverlay={
				<div className="pointer-events-auto">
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
				</div>
			}
			hero={
				<aside
					className="flex h-full min-h-0 flex-col gap-8 py-4"
					data-ui="YourGamesSidebar"
					style={{
						viewTransitionName: "serakki-launcher-navigation",
					}}
				>
					<LauncherHero compact />
					<nav className="grid gap-2">
						{(
							[
								"games",
								"projects",
							] as const
						).map((panel) => (
							<CollectionTab
								key={panel}
								active={collection === panel}
								collection={panel}
								blocked={blocked}
								onSelectFn={() => controls.selectCollectionFn(panel)}
							/>
						))}
					</nav>
					<LinkButton
						data-action="return to main menu"
						className={`${MenuStyle.action} mt-auto`}
						cursorIntent={blocked ? "progress" : undefined}
						disabled={blocked}
						onClick={actions.requestMainMenuFn}
					>
						<ArrowLeft className="size-5" />
						{translate("Back")}
					</LinkButton>
				</aside>
			}
		>
			<div
				className="h-full min-h-0"
				data-ui="GameDirectorySelector"
			>
				<motion.section
					key={collection}
					className="flex h-full min-h-0 flex-col"
					initial={{
						opacity: 0,
						x: 12,
					}}
					animate={{
						opacity: 1,
						x: 0,
					}}
					transition={{
						duration: 0.22,
						ease: "easeOut",
					}}
					{...readDataUiFn({
						dataUi: "YourGamesPanel",
						state: {
							active: true,
							collection,
						},
					})}
				>
					<header className="flex shrink-0 items-center justify-between gap-4 border-b border-line/60 px-6 py-5">
						<div className="grid min-w-0 gap-1">
							<h1 className="text-2xl font-semibold">
								{collection === "games"
									? translate("My Games")
									: translate("Studio projects")}
							</h1>
							<p className="text-sm text-muted">
								{collection === "games"
									? translate("Choose a game project folder to play")
									: translate("Jump back into a game you're making")}
							</p>
						</div>
						{!unavailableCollection ? (
							<LinkButton
								data-action={`refresh ${collection}`}
								disabled={blocked}
								cursorIntent={blocked ? "progress" : undefined}
								className="inline-flex shrink-0 items-center gap-2 rounded-lg px-3 py-2 text-sm text-muted no-underline hover:bg-accent/10 hover:text-accent hover:no-underline"
								onClick={controls.refreshFn}
							>
								<RefreshCw className="size-4" />
								{translate("Refresh")}
							</LinkButton>
						) : null}
					</header>
					{unavailableCollection ? null : (
						<div
							className="flex shrink-0 items-center gap-3 px-6 py-4"
							data-ui="YourGamesActions"
						>
							{collection === "games" ? (
								actions.canImport && (
									<PrimaryButton
										data-action="import game"
										className="min-h-10 gap-2 px-4 py-2 text-sm shadow-none"
										disabled={blocked}
										cursorIntent={blocked ? "progress" : undefined}
										data-ui="YourGamesGameDirectoryImport"
										onClick={controls.uploadFn}
									>
										<PackageOpen className="size-4" />
										{translate("Add a game")}
									</PrimaryButton>
								)
							) : (
								<>
									<PrimaryButton
										data-action="create project"
										className="min-h-10 gap-2 px-4 py-2 text-sm shadow-none"
										disabled={blocked}
										cursorIntent={blocked ? "progress" : undefined}
										data-ui="YourGamesProjectCreateOpen"
										title={translate("Start from scratch and make it yours")}
										onClick={() => dialogs.openCreateFn(controls.readBlockedFn)}
									>
										<FilePlus2 className="size-4" />
										{translate("Make a new game")}
									</PrimaryButton>
									{controls.importJsonDirectoryFn === undefined ? null : (
										<LinkButton
											data-action="open project folder"
											className={`${MenuStyle.action} min-h-10 w-fit px-3 py-2 text-sm`}
											disabled={blocked}
											cursorIntent={blocked ? "progress" : undefined}
											data-ui="YourGamesOpenProjectFolder"
											onClick={controls.importJsonDirectoryFn}
										>
											<FileJson2 className="size-4" />
											{translate("Open your project")}
										</LinkButton>
									)}
								</>
							)}
						</div>
					)}
					{actions.actionError === undefined ? null : (
						<p className="mx-6 mt-3 text-sm text-danger">
							{String(actions.actionError)}
						</p>
					)}
					{collection === "projects" && studioAvailable ? (
						<>
							{projectActions.error === undefined ? null : (
								<p className="mx-6 mt-3 text-sm text-danger">
									{String(projectActions.error)}
								</p>
							)}
							{projectActions.projectRefreshError === undefined ? null : (
								<p className="mx-6 mt-3 text-sm text-danger">
									{translate("Recent projects could not be refreshed.")}
								</p>
							)}
							{projectActions.projectCatalogError === undefined ? null : (
								<p className="mx-6 mt-3 text-sm text-danger">
									{translate("Studio projects could not be loaded.")}{" "}
									{String(projectActions.projectCatalogError)}
								</p>
							)}
						</>
					) : null}
					{unavailableCollection ? (
						<Status
							dataUi="YourGamesStudioStatus"
							icon={FolderKanban}
							size="large"
							variant="flat"
							title={translate("Available in full Serakki")}
							description={
								<Markdown>
									{translate(
										"Make your own games, shape their economies, and share them with others.\n",
									)}
								</Markdown>
							}
						/>
					) : (
						<Scrollable
							className="min-h-0 flex-1 overflow-x-hidden px-6 pb-6 pt-4"
							data-ui="YourGamesRowsScroll"
						>
							<YourGamesList
								openingProjectId={
									openingProject ? openingProject.projectId : undefined
								}
								collection={collection}
								blocked={blocked}
								readBlockedFn={controls.readBlockedFn}
								projects={visibleProjects}
								state={actions.state}
								importCard={actions.importCard}
								onDeleteProjectFn={(candidate) =>
									dialogs.openDeleteFn(candidate, controls.readBlockedFn)
								}
								onDismissInvalidProjectFn={controls.dismissInvalidProjectFn}
								onOpenProjectFolderFn={controls.openProjectFolderFn}
								onRemoveGameDirectoryFn={controls.removeGameDirectoryFn}
							/>
						</Scrollable>
					)}
				</motion.section>
			</div>
		</LauncherPageLayout>
	);
};
