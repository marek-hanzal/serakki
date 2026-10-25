import type { ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { AudioLines, Music2, Pause, Play, Trash2 } from "lucide-react";
import { useStudioEntry } from "~/studio-entry/ui/useStudioEntry";
import { useStudioProject } from "~/authoring-session/ui/useStudioProject";
import { useStudioAudioResourceListController } from "~/audio-authoring/ui/useStudioAudioResourceListController";
import type { useStudioAudioPreview } from "~/audio-authoring/ui/useStudioAudioPreview";
import type { ProjectResourceSchema } from "~/project-authoring/schema/ProjectResourceSchema";
import { useTranslator } from "~/translation/ui/useTranslator";
import { formatByteSizeFn } from "~/ui/fn/formatByteSizeFn";
import { readDataUiFn } from "~/ui/fn/readDataUiFn";
import { LinkButton } from "~/ui/ui/LinkButton";
import { LinkButtonLink } from "~/ui/ui/LinkButtonLink";

export namespace StudioAudioResourceList {
	export interface Selection {
		readonly disabled: boolean;
		readonly toggleFn: (resourceUid: string) => void;
	}
}

interface StudioAudioResourceListProps extends useStudioAudioResourceListController.Props {
	readonly controller: useStudioAudioPreview.Output;
	readonly type: "music" | "sfx";
	readonly renderResourceActionFn?: (resource: ProjectResourceSchema.Type) => ReactNode;
	readonly selection?: StudioAudioResourceList.Selection;
}

/** Shares audio rows and preview controls between the resource library and playlist drafts. */
export const StudioAudioResourceList = ({
	controller,
	type,
	resources,
	revealedResource,
	onResourceDragStartFn,
	onResourceDragEndFn,
	renderResourceActionFn,
	selection,
}: StudioAudioResourceListProps) => {
	const studioEntry = useStudioEntry();
	const project = useStudioProject();
	const translator = useTranslator();
	const { selectedRowRef, dragStartFn, dragEndFn } = useStudioAudioResourceListController({
		revealedResource,
		resources,
		onResourceDragStartFn,
		onResourceDragEndFn,
	});
	const music = type === "music";
	const Icon = music ? Music2 : AudioLines;
	const dataUiPrefix = music ? "StudioMusic" : "StudioSfx";
	return (
		<ul
			className="ak-list grid gap-2"
			data-ui={`${dataUiPrefix}List`}
		>
			{resources.map((resource) => {
				const active = controller.activeResourceUid === resource.uid;
				const playing = active && controller.playing;

				return (
					<li
						className="ak-list-row ak-list-row-interactive grid min-w-0 grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 overflow-hidden px-4 py-3 data-[ui-selected=true]:outline-2 data-[ui-selected=true]:-outline-offset-2 data-[ui-selected=true]:outline-accent data-[ui-seekable=true]:cursor-pointer data-[ui-selectable=true]:cursor-pointer [&[draggable=true]]:cursor-grab"
						key={resource.uid}
						ref={revealedResource?.id === resource.uid ? selectedRowRef : undefined}
						draggable={onResourceDragStartFn !== undefined}
						onDragStart={(event) => dragStartFn(event, resource.uid)}
						onDragEnd={dragEndFn}
						onClick={(event) => {
							if (selection !== undefined) {
								if (!selection.disabled) selection.toggleFn(resource.uid);
								return;
							}
							if (!music) return;
							const bounds = event.currentTarget.getBoundingClientRect();
							controller.seekPlaybackFn(
								resource.uid,
								(event.clientX - bounds.left) / bounds.width,
							);
						}}
						{...readDataUiFn({
							dataUi: `${dataUiPrefix}Row`,
							state: {
								playing,
								selected: revealedResource?.id === resource.uid,
								seekable: music && selection === undefined,
								selectable: selection !== undefined && !selection.disabled,
								state: active ? "active" : undefined,
							},
						})}
					>
						{active && music ? (
							<div
								className="pointer-events-none absolute inset-y-0 left-0 z-0 bg-[var(--ak-list-row-active-progress-surface)] transition-[width] duration-200 ease-linear"
								data-ui={`${dataUiPrefix}Progress`}
								style={{
									width: `${controller.playbackProgress * 100}%`,
								}}
							/>
						) : null}
						<div className="relative z-10 grid size-10 shrink-0 place-items-center rounded-lg bg-surface-raised text-accent">
							<Icon className="size-5" />
						</div>
						<div className="relative z-10 min-w-0">
							{selection === undefined ? (
								<Link
									from={studioEntry}
									className="block w-fit max-w-full truncate font-semibold hover:underline"
									data-ui={`${dataUiPrefix}DetailLink`}
									draggable={false}
									to={
										music
											? "./music/$resourceUid/$sectionId"
											: "./sfx/$resourceUid/$sectionId"
									}
									params={{
										projectId: project.projectId,
										resourceUid: resource.uid,
										sectionId: "view",
									}}
									onClick={(event) => event.stopPropagation()}
								>
									{resource.title}
								</Link>
							) : (
								<span className="block max-w-full truncate font-semibold">
									{resource.title}
								</span>
							)}
							<p className="truncate text-xs text-muted">
								{resource.uid} · {formatByteSizeFn(resource.size)}
							</p>
						</div>
						<div className="relative z-10 flex items-center gap-3">
							{renderResourceActionFn?.(resource)}
							<LinkButton
								data-action={`${playing ? "pause" : "play"} audio ${resource.uid}`}
								className="grid size-10 shrink-0 place-items-center text-foreground"
								data-ui={`${dataUiPrefix}Playback`}
								onClick={(event) => {
									event.stopPropagation();
									controller.togglePlaybackFn(resource.uid);
								}}
							>
								{playing ? (
									<Pause className="size-4" />
								) : (
									<Play className="size-4" />
								)}
							</LinkButton>
							{music ? null : (
								<LinkButtonLink
									data-action={`delete sfx ${resource.uid}`}
									from={studioEntry}
									className="grid size-10 shrink-0 place-items-center"
									data-ui="StudioSfxDeleteLink"
									title={translator.textFn("Delete")}
									draggable={false}
									to="./sfx/$resourceUid/$sectionId"
									params={{
										projectId: project.projectId,
										resourceUid: resource.uid,
										sectionId: "delete",
									}}
									onClick={(event) => event.stopPropagation()}
								>
									<Trash2 className="size-4" />
								</LinkButtonLink>
							)}
						</div>
					</li>
				);
			})}
		</ul>
	);
};
