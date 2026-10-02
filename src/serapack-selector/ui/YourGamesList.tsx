import { match } from "ts-pattern";
import { Tx } from "~/translation/ui/Tx";
import type { ReactNode } from "react";
import { useState } from "react";
import { useMatchRoute } from "@tanstack/react-router";
import {
	FolderKanban,
	FolderOpen,
	FolderX,
	LoaderCircle,
	PackageOpen,
	Play,
	Sparkles,
	Trash2,
} from "lucide-react";

import { formatVersionFn } from "~/game-version/fn/formatVersionFn";
import type { ProjectCandidate } from "~/project-authoring/schema/ProjectCandidateSchema";
import type { SerapackCatalog } from "~/serapack-catalog/service/SerapackCatalog";
import { useTranslator } from "~/translation/ui/useTranslator";
import { PrimaryButton, PrimaryButtonLink } from "~/ui/ui/Button";
import { LinkButton, LinkButtonLink } from "~/ui/ui/LinkButton";
import "./YourGamesList.css";

const formatter = new Intl.DateTimeFormat(undefined, {
	dateStyle: "medium",
	timeStyle: "short",
});

interface YourGamesListProps {
	readonly collection: "serapacks" | "projects";
	readonly actionCards: ReactNode;
	readonly blocked: boolean;
	readonly pendingProjectId?: string;
	readonly projects: ReadonlyArray<ProjectCandidate>;
	readonly state: SerapackCatalog.State;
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
	readonly onPlayProjectFn?: (projectId: string) => void;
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
							className="size-full object-contain p-4"
							onError={() => setFailedUrlFn(iconUrl)}
						/>
					),
				)
				.with(
					{
						kind: "serapack",
					},
					() => <PackageOpen className="size-14 text-accent" />,
				)
				.otherwise(() => (
					<FolderKanban className="size-14 text-accent" />
				))}
		</div>
	);
};

/** Keeps installed packages and authored projects independent, even when their IDs match. */
export const YourGamesList = ({
	collection,
	actionCards,
	blocked,
	pendingProjectId,
	projects,
	state,
	onDeleteProjectFn,
	onDismissInvalidProjectFn,
	onOpenProjectFolderFn,
	onPlayProjectFn,
	onRemoveSerapackFn,
}: YourGamesListProps) => {
	const translator = useTranslator();
	const matchRouteFn = useMatchRoute();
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
						left.title.localeCompare(right.title) ||
						left.packageId.localeCompare(right.packageId),
				)
			: [];
	return (
		<div
			className="grid grid-cols-3 gap-4"
			data-ui="YourGamesList"
		>
			{actionCards}
			{collection === "serapacks" ? (
				<>
					{state.type === "loading" ? (
						<p className="col-span-2 text-sm text-muted">
							<Tx label="Reading local packages…" />
						</p>
					) : null}
					{state.type === "failed" ? (
						<p className="col-span-2 text-sm text-danger">
							<Tx label="Package catalog failed." /> {String(state.error)}
						</p>
					) : null}
					{serapacks.map((serapack) => (
						<article
							key={serapack.packageId}
							className="your-games-card"
							data-ui="YourGamesRow"
							data-row-kind="serapack"
						>
							<GamePreview
								iconUrl={serapack.iconUrl}
								kind="serapack"
							/>
							<div className="flex flex-1 flex-col gap-3 p-4">
								<div className="min-w-0">
									<h2
										className="truncate text-lg font-semibold"
										title={serapack.title}
									>
										{serapack.title}
									</h2>
									<p
										className="mt-1 truncate text-xs text-subtle"
										title={serapack.filename}
									>
										{serapack.filename ?? serapack.packageId} · v
										{serapack.version}
									</p>
								</div>
								<div className="flex items-center gap-2 text-xs text-muted">
									<span>
										<Tx
											label={
												serapack.provenance.type === "official"
													? "Official"
													: "Community"
											}
										/>
									</span>
									{serapack.overridesBundled ? (
										<span className="text-accent">
											<Tx label="User override" />
										</span>
									) : null}
								</div>
								<div className="mt-auto flex items-center justify-between gap-3">
									{serapack.source === "user" ? (
										<LinkButton
											disabled={blocked}
											className="inline-flex items-center gap-1.5 text-xs"
											onClick={() => onRemoveSerapackFn(serapack.packageId)}
										>
											<Trash2 className="size-4" />
											<Tx label="Remove" />
										</LinkButton>
									) : (
										<span />
									)}
									<PrimaryButtonLink
										to="/action/load-game/$packageId"
										preload={false}
										params={{
											packageId: serapack.packageId,
										}}
										disabled={blocked}
										className="min-h-0 gap-1.5 px-4 py-2 text-sm shadow-none"
									>
										<Play className="size-4" />
										<Tx label="Play" />
									</PrimaryButtonLink>
								</div>
							</div>
						</article>
					))}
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
							<GamePreview
								iconUrl={candidate.iconUrl}
								kind="project"
								pending={Boolean(
									openingProject &&
										openingProject.projectId === candidate.project.projectId,
								)}
							/>
							<div className="flex flex-1 flex-col gap-3 p-4">
								<div className="min-w-0">
									<h2
										className="truncate text-lg font-semibold"
										title={candidate.project.title}
									>
										{candidate.project.title}
									</h2>
									<p className="mt-1 text-xs text-subtle">
										v{formatVersionFn(candidate.project.version)} ·{" "}
										<time
											dateTime={new Date(
												candidate.project.updatedAtMs,
											).toISOString()}
										>
											{formatter.format(candidate.project.updatedAtMs)}
										</time>
									</p>
								</div>
								<p className="text-xs text-muted">
									{candidate.ownership === "managed"
										? translator.textFn("Managed")
										: translator.textFn("Custom")}
								</p>
								<div className="mt-auto flex items-center justify-between gap-2">
									<LinkButton
										disabled={blocked}
										data-ui="YourGamesProjectDelete"
										title={translator.textFn("Remove project")}
										onClick={() => onDeleteProjectFn(candidate)}
									>
										<Trash2 className="size-4" />
									</LinkButton>
									<LinkButtonLink
										to="/editor/$projectId/editor/items/list"
										params={{
											projectId: candidate.project.projectId,
										}}
										disabled={blocked}
										className="inline-flex items-center gap-1.5 text-xs"
									>
										<Sparkles className="size-4" />
										<Tx label="Editor" />
									</LinkButtonLink>
									{onPlayProjectFn === undefined ? null : (
										<PrimaryButton
											disabled={blocked}
											cursorIntent={
												pendingProjectId === candidate.project.projectId
													? "progress"
													: undefined
											}
											className="min-h-0 gap-1.5 px-3 py-2 text-sm shadow-none"
											onClick={() =>
												onPlayProjectFn(candidate.project.projectId)
											}
										>
											{pendingProjectId === candidate.project.projectId ? (
												<LoaderCircle className="size-4 animate-spin" />
											) : (
												<Play className="size-4" />
											)}
											{pendingProjectId === candidate.project.projectId
												? translator.textFn("Preparing…")
												: translator.textFn("Play")}
										</PrimaryButton>
									)}
								</div>
							</div>
						</article>
					),
				)
			)}
		</div>
	);
};
