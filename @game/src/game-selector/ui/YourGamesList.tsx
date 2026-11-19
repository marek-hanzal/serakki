import { useGameTranslation } from "~/game-language/ui/useGameTranslation";
import { useAtomValue } from "@effect/atom-react";
import { GameLanguageAtom } from "~/game-language/atom/GameLanguageAtom";
import { MediaImage } from "~/resource-delivery/ui/MediaImage";
import { match } from "ts-pattern";
import { type MouseEvent, type ReactNode } from "react";
import { useGamePreviewController } from "~/game-selector/ui/useGamePreviewController";
import { AnimatePresence, motion } from "motion/react";
import type { useGameDirectorySelectorActions } from "~/game-selector/ui/useGameDirectorySelectorActions";
import { FolderKanban, LoaderCircle, PackageOpen, Play, Trash2 } from "lucide-react";

import { readDataUiFn } from "~/ui/fn/readDataUiFn";
import type { GameDirectoryDescriptor } from "~/game-catalog/type/GameDirectoryDescriptor";
import type { GameDirectoryCatalog } from "~/game-catalog/service/GameDirectoryCatalog";
import { LinkButton } from "~/ui/ui/LinkButton";
import { LinkButtonLink } from "~/ui/ui/LinkButtonLink";
import { MenuStyle } from "~/ui/constant/MenuStyle";
import { Status } from "~/ui/ui/Status";

const catalogCardClassName = `${MenuStyle.shape} group/game relative isolate flex min-w-0 flex-col overflow-hidden border border-line/60 bg-surface-raised/50 transition-[border-color,background-color] duration-180 hover:border-accent/60 hover:bg-surface-raised`;

export namespace YourGamesList {
	export interface Navigation {
		readonly gameHrefFn: (packageId: string) => string;
	}
}
interface YourGamesListProps {
	readonly navigation?: YourGamesList.Navigation;
	readonly blocked: boolean;
	readonly readBlockedFn?: () => boolean;
	readonly state: GameDirectoryCatalog.State;
	readonly importCard: useGameDirectorySelectorActions.ImportCard;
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
	readonly kind: "game";
	readonly navigation?: YourGamesList.Navigation;
}) => {
	const blockNavigationFn = (event: MouseEvent<HTMLAnchorElement>) => {
		if (blocked || readBlockedFn?.() === true) event.preventDefault();
	};
	if (navigation !== undefined) {
		const href = navigation.gameHrefFn(id);
		return (
			<a
				data-action={`open ${kind} ${id}`}
				href={blocked ? undefined : href}
				onClick={blockNavigationFn}
				className="absolute inset-0 flex flex-col rounded-[inherit] text-foreground hover:text-foreground hover:no-underline cursor-pointer data-[ui-disabled=true]:cursor-not-allowed"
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
	return (
		<LinkButtonLink
			data-action={`open game ${id}`}
			to="/desktop/enter-game/$packageId"
			params={{
				packageId: id,
			}}
			preload={false}
			onClick={blockNavigationFn}
			disabled={blocked}
			className="absolute inset-0 flex flex-col rounded-[inherit] text-foreground hover:text-foreground hover:no-underline"
			data-ui="YourGamesCardOpen"
		>
			{children}
		</LinkButtonLink>
	);
};

const GamePreview = ({
	iconUrl,
	kind,
	opening = false,
	pending = false,
}: {
	readonly kind: "directory" | "project";
	readonly opening?: boolean;
} & useGamePreviewController.Props) => {
	const preview = useGamePreviewController({
		iconUrl,
		pending,
	});
	return (
		<div
			className="group/preview absolute inset-0 grid place-items-center bg-[color-mix(in_srgb,var(--ak-accent)_8%,var(--ak-canvas))] group-data-[ui-locked=true]/game:saturate-35"
			{...readDataUiFn({
				dataUi: "GamePreview",
				state: {
					opening,
				},
			})}
		>
			{match(preview)
				.with(
					{
						status: "pending",
					},
					() =>
						kind === "project" ? (
							<FolderKanban className="size-16 text-subtle/40" />
						) : (
							<PackageOpen className="size-16 text-subtle/40" />
						),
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
							className="size-full object-contain p-4 transition-[transform,opacity] duration-300 ease-out group-hover/game:scale-105 group-data-[ui-opening=true]/preview:opacity-60"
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
			{opening ? (
				<LoaderCircle className="pointer-events-none absolute size-8 animate-spin text-accent" />
			) : null}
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
				<div className="absolute inset-0">
					<GamePreview
						iconUrl={directory.iconUrl}
						kind="directory"
					/>
				</div>
				<div className="relative z-1 mt-auto grid shrink-0 gap-1 rounded-b-[inherit] bg-canvas/55 py-3 pl-8 pr-4 text-shadow-caption backdrop-blur-sm">
					<div className="flex items-center gap-2.5">
						<Play className="size-4 shrink-0 text-accent" />
						<h2
							className="min-w-0 flex-1 truncate text-base font-semibold"
							title={title}
						>
							{title}
						</h2>
						<span className="shrink-0 text-xs text-subtle">v{directory.version}</span>
					</div>
					{directory.overridesBundled ? (
						<p className="pl-6.5 text-xs text-accent">{translate("User override")}</p>
					) : null}
				</div>
			</CatalogOpenLink>
			{directory.source === "user" && onRemoveFn !== undefined ? (
				<LinkButton
					data-action={`remove game ${directory.packageId}`}
					disabled={blocked}
					className="absolute right-3 top-3 z-2 inline-flex items-center gap-1.5 rounded-lg bg-canvas/80 px-2 py-1.5 text-xs text-muted hover:text-danger"
					onClick={() => onRemoveFn(directory.packageId)}
				>
					<Trash2 className="size-4" />
					{translate("Remove")}
				</LinkButton>
			) : null}
		</>
	);
};

/** Installed games retain their canonical catalog and import settlement. */
export const YourGamesList = ({
	blocked,
	readBlockedFn,
	state,
	importCard,
	onRemoveGameDirectoryFn,
	navigation,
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
			className="grid min-h-full grid-cols-3 content-start gap-4"
			data-ui="YourGamesList"
		>
			{state.type === "loading" ? (
				<article
					className={`${catalogCardClassName} h-72`}
					data-ui="YourGamesCatalogPending"
				>
					<GamePreview
						kind="directory"
						pending
					/>
				</article>
			) : null}
			{state.type === "failed" ? (
				<p className="col-span-full text-sm text-danger">
					{translate("Package catalog failed.")} {String(state.error)}
				</p>
			) : null}

			{state.type === "ready" && rows.length === 0 ? (
				<div className="col-span-full">
					<Status
						icon={PackageOpen}
						size="large"
						variant="flat"
						title={translate("Add a game")}
						description={translate("Choose a game project folder to play")}
					/>
				</div>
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
						className={`${catalogCardClassName} h-72`}
						data-row-kind={directory === undefined ? undefined : "directory"}
						data-ui={
							directory === undefined ? "YourGamesImportPending" : "YourGamesRow"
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
									className="absolute inset-0 rounded-[inherit]"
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
		</div>
	);
};
