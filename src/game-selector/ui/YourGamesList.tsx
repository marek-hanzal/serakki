import { useGameTranslation } from "~/game-language/ui/useGameTranslation";
import { useAtomValue } from "@effect/atom-react";
import { GameLanguageAtom } from "~/game-language/atom/GameLanguageAtom";
import { MediaImage } from "~/resource-delivery/ui/MediaImage";
import { match } from "ts-pattern";
import { useMemo, type MouseEvent, type ReactNode } from "react";
import { useGamePreviewController } from "~/game-selector/ui/useGamePreviewController";
import { AnimatePresence, motion } from "motion/react";
import type { useGameDirectorySelectorActions } from "~/game-selector/ui/useGameDirectorySelectorActions";
import { FolderKanban, FolderOpen, FolderX, LoaderCircle, Play, Trash2 } from "lucide-react";

import { readDataUiFn } from "~/ui/fn/readDataUiFn";
import { formatVersionFn } from "~/game-version/fn/formatVersionFn";
import type { ProjectCandidateSchema } from "~/project-authoring/schema/ProjectCandidateSchema";
import type { GameDirectoryDescriptor } from "~/game-catalog/type/GameDirectoryDescriptor";
import type { GameDirectoryCatalog } from "~/game-catalog/service/GameDirectoryCatalog";
import { LinkButton } from "~/ui/ui/LinkButton";
import { LinkButtonLink } from "~/ui/ui/LinkButtonLink";

const ProjectUpdatedAt = ({ updatedAtMs }: { readonly updatedAtMs: number }) => {
	const { language } = useGameTranslation();
	const formatter = useMemo(
		() =>
			new Intl.DateTimeFormat(language, {
				dateStyle: "medium",
				timeStyle: "short",
			}),
		[
			language,
		],
	);
	const date = new Date(updatedAtMs);
	// Accepted project revisions may outlive Date's range; display limits cannot block the project.
	return Number.isFinite(date.getTime()) ? (
		<time
			className="text-xs text-subtle"
			dateTime={date.toISOString()}
		>
			{formatter.format(date)}
		</time>
	) : (
		<span className="text-xs text-subtle">—</span>
	);
};

export namespace YourGamesList {
	export interface Navigation {
		readonly gameHrefFn: (packageId: string) => string;
		readonly projectHrefFn: (projectId: string) => string;
	}
}

interface YourGamesListProps {
	readonly navigation?: YourGamesList.Navigation;
	readonly openingProjectId?: string;
	readonly collection: "games" | "projects";
	readonly actionCards: ReactNode;
	readonly blocked: boolean;
	readonly readBlockedFn?: () => boolean;
	readonly projects: ReadonlyArray<ProjectCandidateSchema.Type>;
	readonly state: GameDirectoryCatalog.State;
	readonly importCard: useGameDirectorySelectorActions.ImportCard;
	readonly onDeleteProjectFn?: (
		candidate: Extract<
			ProjectCandidateSchema.Type,
			{
				type: "valid";
			}
		>,
	) => void;
	readonly onDismissInvalidProjectFn?: (root: string) => void;
	readonly onOpenProjectFolderFn?: (root: string) => void;
	readonly onRemoveGameDirectoryFn?: (packageId: string) => void;
}

/** Hosts may navigate across documents without mounting the desktop route/session owners. */
const CatalogOpenLink = ({
	children,
	blocked,
	readBlockedFn,
	id,
	kind,
	navigation,
}: {
	readonly children: ReactNode;
	readonly blocked: boolean;
	readonly readBlockedFn?: () => boolean;
	readonly id: string;
	readonly kind: "game" | "project";
	readonly navigation?: YourGamesList.Navigation;
}) => {
	const blockNavigationFn = (event: MouseEvent<HTMLAnchorElement>) => {
		if (blocked || readBlockedFn?.() === true) event.preventDefault();
	};
	if (navigation !== undefined) {
		const href = kind === "game" ? navigation.gameHrefFn(id) : navigation.projectHrefFn(id);
		return (
			<a
				data-action={`open ${kind} ${id}`}
				href={blocked ? undefined : href}
				onClick={blockNavigationFn}
				className="absolute inset-0 block text-foreground after:pointer-events-none after:absolute after:inset-0 after:bg-(image:--ak-game-card-shade) hover:text-foreground hover:no-underline cursor-pointer data-[ui-disabled=true]:cursor-not-allowed"
				{...readDataUiFn({
					dataUi: "YourGamesCardOpen",
					state: {
						disabled: blocked,
					},
				})}
			>
				{children}
			</a>
		);
	}
	return kind === "game" ? (
		<LinkButtonLink
			data-action={`open game ${id}`}
			to="/desktop/action/load-game/$packageId"
			params={{
				packageId: id,
			}}
			preload={false}
			onClick={blockNavigationFn}
			disabled={blocked}
			className="absolute inset-0 block text-foreground after:pointer-events-none after:absolute after:inset-0 after:bg-(image:--ak-game-card-shade) hover:text-foreground hover:no-underline"
			data-ui="YourGamesCardOpen"
		>
			{children}
		</LinkButtonLink>
	) : (
		<LinkButtonLink
			data-action={`open project ${id}`}
			to="/desktop/studio/$projectId/items/list"
			params={{
				projectId: id,
			}}
			preload={false}
			onClick={blockNavigationFn}
			disabled={blocked}
			className="absolute inset-0 block text-foreground after:pointer-events-none after:absolute after:inset-0 after:bg-(image:--ak-game-card-shade) hover:text-foreground hover:no-underline"
			data-ui="YourGamesCardOpen"
		>
			{children}
		</LinkButtonLink>
	);
};

const GamePreview = ({
	iconUrl,
	kind,
	pending = false,
}: {
	readonly kind: "directory" | "project";
} & useGamePreviewController.Props) => {
	const preview = useGamePreviewController({
		iconUrl,
		pending,
	});
	return (
		<div className="absolute inset-0 grid place-items-center bg-[color-mix(in_srgb,var(--ak-accent)_8%,var(--ak-canvas))] group-data-[ui-locked=true]/game:saturate-35">
			{match(preview)
				.with(
					{
						status: "pending",
					},
					() => <LoaderCircle className="size-12 animate-spin text-accent" />,
				)
				.with(
					{
						status: "image",
					},
					({ url, key, onFailureFn }) => (
						<MediaImage
							key={key}
							src={url}
							alt=""
							className="size-full object-cover"
							onFailureFn={onFailureFn}
						/>
					),
				)
				.with(
					{
						status: "fallback",
					},
					() =>
						kind === "directory" ? (
							<Play className="size-14 text-accent" />
						) : (
							<FolderKanban className="size-14 text-accent" />
						),
				)
				.exhaustive()}
		</div>
	);
};

const GameDirectoryCardContent = ({
	directory,
	blocked,
	readBlockedFn,
	onRemoveFn,
	navigation,
}: {
	readonly directory: GameDirectoryDescriptor;
	readonly blocked: boolean;
	readonly readBlockedFn?: () => boolean;
	readonly onRemoveFn?: (packageId: string) => void;
	readonly navigation?: YourGamesList.Navigation;
}) => {
	const { translate } = useGameTranslation();
	const language = useAtomValue(GameLanguageAtom);
	const title =
		(language === "en" ? undefined : directory.titleTranslations?.[language]) ??
		directory.title;
	return (
		<>
			<CatalogOpenLink
				id={directory.packageId}
				kind="game"
				blocked={blocked}
				readBlockedFn={readBlockedFn}
				navigation={navigation}
			>
				<GamePreview
					iconUrl={directory.iconUrl}
					kind="directory"
				/>
				<div className="absolute inset-x-4 top-4 z-1 flex items-baseline gap-3 text-shadow-caption">
					<h2
						className="min-w-0 flex-1 truncate text-lg font-semibold"
						title={title}
					>
						{title}
					</h2>
					<span className="shrink-0 text-xs text-subtle">v{directory.version}</span>
				</div>
				{directory.overridesBundled ? (
					<div className="absolute bottom-4 left-4 right-24 z-1 flex flex-col gap-1.5 text-shadow-caption">
						<p className="text-xs text-accent">{translate("User override")}</p>
					</div>
				) : null}
			</CatalogOpenLink>
			{directory.source === "user" && onRemoveFn !== undefined ? (
				<LinkButton
					data-action={`remove game ${directory.packageId}`}
					disabled={blocked}
					className="absolute bottom-4 right-4 z-2 inline-flex items-center gap-1.5 text-xs"
					onClick={() => onRemoveFn(directory.packageId)}
				>
					<Trash2 className="size-4" />
					{translate("Remove")}
				</LinkButton>
			) : null}
		</>
	);
};

/** Keeps installed packages and authored projects independent, even when their IDs match. */
export const YourGamesList = ({
	collection,
	actionCards,
	blocked,
	readBlockedFn,
	projects,
	state,
	importCard,
	onDeleteProjectFn,
	onDismissInvalidProjectFn,
	onOpenProjectFolderFn,
	onRemoveGameDirectoryFn,
	navigation,
	openingProjectId,
}: YourGamesListProps) => {
	const { translate } = useGameTranslation();

	if (state.type === "fatal") throw state.cause;
	const games =
		state.type === "ready"
			? [
					...state.games,
				].sort(
					(left, right) =>
						left.title.localeCompare(right.title) ||
						left.packageId.localeCompare(right.packageId),
				)
			: [];
	// One presentation key survives import settlement; descriptors always come from the catalog.
	const rows = [
		...(importCard?.type === "pending"
			? [
					{
						key: `import:${importCard.sequence}`,
						directory: undefined,
					},
				]
			: []),
		...games
			.filter(
				(directory) =>
					importCard?.type !== "pending" ||
					importCard.existingPackageIds.includes(directory.packageId),
			)
			.map((directory) => ({
				key:
					importCard?.type === "complete" && importCard.packageId === directory.packageId
						? `import:${importCard.sequence}`
						: `directory:${directory.packageId}`,
				directory,
			})),
	];
	return (
		<div
			className="grid min-h-full grid-cols-3 content-start gap-4 data-[ui-empty-projects=true]:auto-cols-[minmax(0,calc((100%-2rem)/3))] data-[ui-empty-projects=true]:grid-flow-col data-[ui-empty-projects=true]:grid-cols-none data-[ui-empty-projects=true]:content-center data-[ui-empty-projects=true]:justify-center"
			{...readDataUiFn({
				dataUi: "YourGamesList",
				state: {
					emptyProjects: collection === "projects" && projects.length === 0,
				},
			})}
		>
			{actionCards}
			{collection === "games" ? (
				<>
					{state.type === "loading" ? (
						<article
							className="group/game relative flex min-h-68 min-w-0 flex-col overflow-hidden rounded-3xl border border-line bg-surface-raised transition-[border-color,box-shadow] duration-180 ease-[ease] hover:border-accent hover:ring hover:ring-accent/25"
							data-ui="YourGamesCatalogPending"
						>
							<GamePreview
								kind="directory"
								pending
							/>
						</article>
					) : null}
					{state.type === "failed" ? (
						<p className="col-span-2 text-sm text-danger">
							{translate("Package catalog failed.")} {String(state.error)}
						</p>
					) : null}

					{rows.map(({ key, directory }) => {
						return (
							<motion.article
								key={key}
								layout="position"
								initial={
									directory === undefined
										? {
												opacity: 0,
												scale: 0.96,
												y: 12,
											}
										: false
								}
								animate={{
									opacity: 1,
									scale: 1,
									y: 0,
								}}
								transition={{
									duration: 0.3,
									layout: {
										duration: 0.4,
									},
								}}
								className="group/game relative flex min-h-68 min-w-0 flex-col overflow-hidden rounded-3xl border border-line bg-surface-raised transition-[border-color,box-shadow] duration-180 ease-[ease] hover:border-accent hover:ring hover:ring-accent/25"
								data-row-kind={directory === undefined ? undefined : "directory"}
								data-ui={
									directory === undefined
										? "YourGamesImportPending"
										: "YourGamesRow"
								}
							>
								<AnimatePresence initial={false}>
									{directory === undefined ? (
										<motion.div
											key="loader"
											className="absolute inset-0"
											exit={{
												opacity: 0,
												scale: 0.85,
											}}
											transition={{
												duration: 0.2,
											}}
										>
											<GamePreview
												kind="directory"
												pending
											/>
										</motion.div>
									) : (
										<motion.div
											key="game"
											className="absolute inset-0"
											initial={{
												opacity: 0,
											}}
											animate={{
												opacity: 1,
											}}
											transition={{
												duration: 0.35,
											}}
										>
											<GameDirectoryCardContent
												directory={directory}
												blocked={blocked}
												readBlockedFn={readBlockedFn}
												onRemoveFn={onRemoveGameDirectoryFn}
												navigation={navigation}
											/>
										</motion.div>
									)}
								</AnimatePresence>
							</motion.article>
						);
					})}
				</>
			) : (
				projects.map((candidate) =>
					candidate.type === "invalid" ? (
						<article
							key={candidate.root}
							className="relative flex min-h-68 min-w-0 flex-col overflow-hidden rounded-3xl border border-line bg-surface-raised transition-[border-color,box-shadow] duration-180 ease-[ease] hover:border-accent hover:ring hover:ring-accent/25 p-4"
							data-ui="YourGamesInvalidProjectRow"
						>
							<div className="grid h-32 place-items-center">
								<FolderX className="size-14 text-danger" />
							</div>
							<h2 className="truncate text-lg font-semibold">{candidate.title}</h2>
							<p className="mt-2 text-xs text-danger">{candidate.validationError}</p>
							<p
								className="mt-2 truncate text-xs text-subtle"
								title={candidate.root}
							>
								{candidate.root}
							</p>
							<div className="mt-auto flex justify-between gap-3 pt-4">
								{onOpenProjectFolderFn === undefined ? null : (
									<LinkButton
										data-action="open project folder"
										disabled={blocked}
										className="inline-flex items-center gap-1.5 text-xs"
										onClick={() => onOpenProjectFolderFn(candidate.root)}
									>
										<FolderOpen className="size-4" />
										{translate("Open folder")}
									</LinkButton>
								)}
								{onDismissInvalidProjectFn === undefined ? null : (
									<LinkButton
										data-action="remove project from recent"
										disabled={blocked}
										title={translate("Remove from Recent")}
										onClick={() => onDismissInvalidProjectFn(candidate.root)}
									>
										<Trash2 className="size-4" />
									</LinkButton>
								)}
							</div>
						</article>
					) : (
						<article
							key={candidate.project.projectId}
							className="group/game relative flex min-h-68 min-w-0 flex-col overflow-hidden rounded-3xl border border-line bg-surface-raised transition-[border-color,box-shadow] duration-180 ease-[ease] hover:border-accent hover:ring hover:ring-accent/25"
							data-ui="YourGamesRow"
							data-row-kind="project"
						>
							<CatalogOpenLink
								id={candidate.project.projectId}
								kind="project"
								blocked={blocked}
								readBlockedFn={readBlockedFn}
								navigation={navigation}
							>
								<GamePreview
									iconUrl={candidate.iconUrl}
									kind="project"
									pending={openingProjectId === candidate.project.projectId}
								/>
								<div className="absolute inset-x-4 top-4 z-1 flex items-baseline gap-3 text-shadow-caption">
									<h2
										className="min-w-0 flex-1 truncate text-lg font-semibold"
										title={candidate.project.title}
									>
										{candidate.project.title}
									</h2>
									<span className="shrink-0 text-xs text-subtle">
										v{formatVersionFn(candidate.project.version)}
									</span>
								</div>
								<div className="absolute bottom-4 left-4 right-24 z-1 flex flex-col gap-1.5 text-shadow-caption">
									<ProjectUpdatedAt updatedAtMs={candidate.project.updatedAtMs} />
									<p className="text-xs text-muted">
										{candidate.ownership === "managed"
											? translate("Managed")
											: translate("Custom")}
									</p>
								</div>
							</CatalogOpenLink>
							{onDeleteProjectFn === undefined ? null : (
								<LinkButton
									data-action={`delete project ${candidate.project.projectId}`}
									disabled={blocked}
									className="absolute bottom-4 right-4 z-2"
									data-ui="YourGamesProjectDelete"
									title={translate("Remove project")}
									onClick={() => onDeleteProjectFn(candidate)}
								>
									<Trash2 className="size-4" />
								</LinkButton>
							)}
						</article>
					),
				)
			)}
		</div>
	);
};
