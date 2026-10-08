import { match } from "ts-pattern";
import { Tx } from "~/translation/ui/Tx";
import type { ReactNode } from "react";
import { useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import type { useSerapackSelectorActions } from "~/serapack-selector/ui/useSerapackSelectorActions";
import { useMatchRoute } from "@tanstack/react-router";
import {
	FolderKanban,
	FolderOpen,
	FolderX,
	LoaderCircle,
	LockKeyhole,
	Play,
	Trash2,
} from "lucide-react";

import { SerakkiBuild } from "~/application-build/constant/SerakkiBuild";
import { readDataUiFn } from "~/ui/fn/readDataUiFn";
import { formatVersionFn } from "~/game-version/fn/formatVersionFn";
import type { ProjectCandidate } from "~/project-authoring/schema/ProjectCandidateSchema";
import type { SerapackDescriptor } from "~/serapack-catalog/type/SerapackDescriptor";
import type { SerapackCatalog } from "~/serapack-catalog/service/SerapackCatalog";
import { useTranslator } from "~/translation/ui/useTranslator";
import { LinkButton, LinkButtonLink } from "~/ui/ui/LinkButton";
import "./YourGamesList.css";

const formatter = new Intl.DateTimeFormat(undefined, {
	dateStyle: "medium",
	timeStyle: "short",
});

const ProjectUpdatedAt = ({ updatedAtMs }: { readonly updatedAtMs: number }) => {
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

interface YourGamesListProps {
	readonly collection: "serapacks" | "projects";
	readonly actionCards: ReactNode;
	readonly blocked: boolean;
	readonly projects: ReadonlyArray<ProjectCandidate>;
	readonly state: SerapackCatalog.State;
	readonly importCard: useSerapackSelectorActions.ImportCard;
	readonly onDeleteProjectFn: (
		candidate: Extract<
			ProjectCandidate,
			{
				type: "valid";
			}
		>,
	) => void;
	readonly onDismissInvalidProjectFn?: (root: string) => void;
	readonly onOpenProjectFolderFn?: (root: string) => void;
	readonly onRemoveSerapackFn: (packageId: string) => void;
}

const GamePreview = ({
	iconUrl,
	kind,
	pending = false,
}: {
	readonly iconUrl?: string;
	readonly kind: "serapack" | "project";
	readonly pending?: boolean;
}) => {
	const [failedUrl, setFailedUrlFn] = useState<string>();
	return (
		<div className="your-games-preview">
			{match({
				pending,
				iconUrl,
				kind,
			})
				.with(
					{
						pending: true,
					},
					() => <LoaderCircle className="size-12 animate-spin text-accent" />,
				)
				.when(
					({ iconUrl }) => iconUrl !== undefined && failedUrl !== iconUrl,
					({ iconUrl }) => (
						<img
							src={iconUrl}
							alt=""
							className="size-full object-cover"
							onError={() => setFailedUrlFn(iconUrl)}
						/>
					),
				)
				.with(
					{
						kind: "serapack",
					},
					() => <Play className="size-14 text-accent" />,
				)
				.otherwise(() => (
					<FolderKanban className="size-14 text-accent" />
				))}
		</div>
	);
};

const SerapackCardContent = ({
	serapack,
	blocked,
	locked,
	onRemoveFn,
}: {
	readonly serapack: SerapackDescriptor;
	readonly blocked: boolean;
	readonly locked: boolean;
	readonly onRemoveFn: (packageId: string) => void;
}) => (
	<>
		<LinkButtonLink
			to="/action/load-game/$packageId"
			preload={false}
			params={{
				packageId: serapack.packageId,
			}}
			disabled={blocked || locked}
			className="your-games-card-open"
			data-ui="YourGamesCardOpen"
		>
			<GamePreview
				iconUrl={serapack.iconUrl}
				kind="serapack"
			/>
			{locked ? (
				<div
					className="your-games-card-lock"
					data-ui="YourGamesCardLock"
				>
					<LockKeyhole className="size-12 text-muted" />
					<span className="text-xs text-muted">
						<Tx label="Available in full Serakki" />
					</span>
				</div>
			) : null}
			<div className="your-games-card-heading">
				<h2
					className="truncate text-lg font-semibold"
					title={serapack.title}
				>
					{serapack.title}
				</h2>
				<span className="shrink-0 text-xs text-subtle">v{serapack.version}</span>
			</div>
			<div className="your-games-card-details">
				<p
					className="truncate text-xs text-subtle"
					title={serapack.filename}
				>
					{serapack.filename ?? serapack.packageId}
				</p>
				<p className="flex gap-2 text-xs text-muted">
					<Tx
						label={serapack.provenance.type === "official" ? "Official" : "Community"}
					/>
					{serapack.overridesBundled ? (
						<span className="text-accent">
							<Tx label="User override" />
						</span>
					) : null}
				</p>
			</div>
		</LinkButtonLink>
		{serapack.source === "user" ? (
			<LinkButton
				disabled={blocked}
				className="your-games-card-remove inline-flex items-center gap-1.5 text-xs"
				onClick={() => onRemoveFn(serapack.packageId)}
			>
				<Trash2 className="size-4" />
				<Tx label="Remove" />
			</LinkButton>
		) : null}
	</>
);

/** Keeps installed packages and authored projects independent, even when their IDs match. */
export const YourGamesList = ({
	collection,
	actionCards,
	blocked,
	projects,
	state,
	importCard,
	onDeleteProjectFn,
	onDismissInvalidProjectFn,
	onOpenProjectFolderFn,
	onRemoveSerapackFn,
}: YourGamesListProps) => {
	const translator = useTranslator();
	const matchRouteFn = useMatchRoute();
	if (state.type === "fatal") throw state.cause;
	const openingProject = matchRouteFn({
		to: "/editor/$projectId",
		pending: true,
		fuzzy: true,
		includeSearch: false,
	});
	const serapacks =
		state.type === "ready"
			? [
					...state.serapacks,
				].sort(
					(left, right) =>
						Number(SerakkiBuild.SERAKKI_MODE === "mini" && left.runtime === "game") -
							Number(
								SerakkiBuild.SERAKKI_MODE === "mini" && right.runtime === "game",
							) ||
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
						serapack: undefined,
					},
				]
			: []),
		...serapacks
			.filter(
				(serapack) =>
					importCard?.type !== "pending" ||
					importCard.existingPackageIds.includes(serapack.packageId),
			)
			.map((serapack) => ({
				key:
					importCard?.type === "complete" && importCard.packageId === serapack.packageId
						? `import:${importCard.sequence}`
						: `serapack:${serapack.packageId}`,
				serapack,
			})),
	];
	return (
		<div
			{...readDataUiFn({
				dataUi: "YourGamesList",
				state: {
					emptyProjects: collection === "projects" && projects.length === 0,
				},
			})}
		>
			{actionCards}
			{collection === "serapacks" ? (
				<>
					{state.type === "loading" ? (
						<article
							className="your-games-card"
							data-ui="YourGamesCatalogPending"
						>
							<GamePreview
								kind="serapack"
								pending
							/>
						</article>
					) : null}
					{state.type === "failed" ? (
						<p className="col-span-2 text-sm text-danger">
							<Tx label="Package catalog failed." /> {String(state.error)}
						</p>
					) : null}

					{rows.map(({ key, serapack }) => {
						const locked =
							SerakkiBuild.SERAKKI_MODE === "mini" && serapack?.runtime === "game";
						return (
							<motion.article
								key={key}
								layout="position"
								initial={
									serapack === undefined
										? {
												opacity: 0,
												scale: 0.96,
												y: 12,
											}
										: false
								}
								animate={{
									opacity: locked ? 0.65 : 1,
									scale: 1,
									y: 0,
								}}
								transition={{
									duration: 0.3,
									layout: {
										duration: 0.4,
									},
								}}
								className="your-games-card"
								data-row-kind={serapack === undefined ? undefined : "serapack"}
								{...readDataUiFn({
									dataUi:
										serapack === undefined
											? "YourGamesImportPending"
											: "YourGamesRow",
									state: {
										locked,
									},
								})}
							>
								<AnimatePresence initial={false}>
									{serapack === undefined ? (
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
												kind="serapack"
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
											<SerapackCardContent
												serapack={serapack}
												blocked={blocked}
												locked={locked}
												onRemoveFn={onRemoveSerapackFn}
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
							className="your-games-card p-4"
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
										disabled={blocked}
										className="inline-flex items-center gap-1.5 text-xs"
										onClick={() => onOpenProjectFolderFn(candidate.root)}
									>
										<FolderOpen className="size-4" />
										<Tx label="Open folder" />
									</LinkButton>
								)}
								{onDismissInvalidProjectFn === undefined ? null : (
									<LinkButton
										disabled={blocked}
										title={translator.textFn("Remove from Recent")}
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
							className="your-games-card"
							data-ui="YourGamesRow"
							data-row-kind="project"
						>
							<LinkButtonLink
								to="/editor/$projectId/editor/items/list"
								params={{
									projectId: candidate.project.projectId,
								}}
								preload={false}
								disabled={blocked}
								className="your-games-card-open"
								data-ui="YourGamesCardOpen"
							>
								<GamePreview
									iconUrl={candidate.iconUrl}
									kind="project"
									pending={Boolean(
										openingProject &&
											openingProject.projectId ===
												candidate.project.projectId,
									)}
								/>
								<div className="your-games-card-heading">
									<h2
										className="truncate text-lg font-semibold"
										title={candidate.project.title}
									>
										{candidate.project.title}
									</h2>
									<span className="shrink-0 text-xs text-subtle">
										v{formatVersionFn(candidate.project.version)}
									</span>
								</div>
								<div className="your-games-card-details">
									<ProjectUpdatedAt updatedAtMs={candidate.project.updatedAtMs} />
									<p className="text-xs text-muted">
										{candidate.ownership === "managed"
											? translator.textFn("Managed")
											: translator.textFn("Custom")}
									</p>
								</div>
							</LinkButtonLink>
							<LinkButton
								disabled={blocked}
								className="your-games-card-remove"
								data-ui="YourGamesProjectDelete"
								title={translator.textFn("Remove project")}
								onClick={() => onDeleteProjectFn(candidate)}
							>
								<Trash2 className="size-4" />
							</LinkButton>
						</article>
					),
				)
			)}
		</div>
	);
};
