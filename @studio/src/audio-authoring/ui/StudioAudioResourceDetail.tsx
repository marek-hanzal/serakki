// long-file: 302 lines; one routed audio detail: header, section tabs, preview player and the read-only view render from one detail controller projection; edit and delete own their sections.
import type { z } from "zod";
import { StudioSectionTitle } from "~studio/authoring-shell/ui/StudioSectionTitle";
import { useStudioAudioResourceDetailController } from "~studio/audio-authoring/ui/useStudioAudioResourceDetailController";
import { useStudioEntry } from "~studio/studio-entry/ui/useStudioEntry";
import type { ResourceProjectionSchema } from "~/game-config-resource/schema/ResourceProjectionSchema";
import { match, P } from "ts-pattern";
import { ShortcutLabel } from "~studio/studio-control/ui/ShortcutLabel";
import { StudioAudioPreviewPlayer } from "~studio/audio-authoring/ui/StudioAudioPreviewPlayer";
import { formatForDisplay } from "@tanstack/react-hotkeys";
import { Tooltip } from "~/primitive/ui/Tooltip";
import { FileQuestion, Pencil } from "lucide-react";
import { useMemo } from "react";

import { useStudioAudioPreview } from "~studio/audio-authoring/ui/useStudioAudioPreview";
import { StudioAudioResourceEdit } from "~studio/audio-authoring/ui/StudioAudioResourceEdit";
import { StudioAudioResourceDelete } from "~studio/audio-authoring/ui/StudioAudioResourceDelete";
import { useStudioProject } from "~studio/authoring-session/ui/useStudioProject";
import { StudioHistoryBackButton } from "~studio/authoring-shell/ui/StudioHistoryBackButton";
import { StudioSectionBar } from "~studio/authoring-shell/ui/StudioSectionBar";
import { StudioSectionNavigation } from "~studio/authoring-shell/ui/StudioSectionNavigation";
import { StudioSectionPage } from "~studio/authoring-shell/ui/StudioSectionPage";
import { FormSectionDivider } from "~/primitive/ui/FormSectionDivider";
import { readGameResourceUsagesFn } from "~/game-config-resource/fn/readGameResourceUsagesFn";

import { SfxEventPresentation } from "~studio/sfx-authoring/constant/SfxEventPresentation";
import { formatByteSizeFn } from "~studio/studio-control/fn/formatByteSizeFn";
import { sectionLinkClassName } from "~/primitive/constant/sectionLinkClassName";
import { PrimaryButtonLink } from "~/primitive/ui/PrimaryButtonLink";
import { LinkButtonLink } from "~/primitive/ui/LinkButtonLink";
import { Status } from "~/primitive/ui/Status";
import { Fact } from "~studio/studio-control/ui/Fact";
import { FactList } from "~studio/studio-control/ui/FactList";
import { StudioRootCard } from "~studio/authoring-shell/ui/StudioRootCard";

const StudioAudioPreview = ({
	resource,
	type,
}: {
	readonly resource: z.infer<typeof ResourceProjectionSchema>;
	readonly type: "music" | "sfx";
}) => {
	const resourceUids = useMemo(
		() => [
			resource.uid,
		],
		[
			resource.uid,
		],
	);
	const preview = useStudioAudioPreview({
		resourceUids,
		type,
	});
	return (
		<StudioAudioPreviewPlayer
			error={preview.playbackError}
			progress={preview.playbackProgress}
			playing={preview.playing}
			seekFn={(progress) => preview.seekPlaybackFn(resource.uid, progress)}
			toggleFn={() => preview.togglePlaybackFn(resource.uid)}
		/>
	);
};

const StudioAudioResourceUsageFact = ({ resourceUid }: { readonly resourceUid: number }) => {
	const project = useStudioProject();
	const labels = readGameResourceUsagesFn(project.config)
		.filter((usage) => usage.resourceUid === resourceUid)
		.map((usage) =>
			match(usage)
				.with(
					{
						owner: "item",
					},
					({ ownerLabel }) => ownerLabel,
				)
				.with(
					{
						resourceType: "sfx",
					},
					({ roleLabel }) =>
						SfxEventPresentation.find(({ event }) => event === roleLabel)?.label ??
						roleLabel,
				)
				.otherwise(() => "Playlist"),
		);
	return (
		<Fact
			label="Usage"
			value={labels.length === 0 ? "Unused" : labels.join(", ")}
		/>
	);
};

/** Shared Music/SFX detail keeps stable identity visible and metadata editing separate from audio playback. */
export const StudioAudioResourceDetail = ({
	resourceUid,
	type,
	section,
}: useStudioAudioResourceDetailController.Props) => {
	const studioEntry = useStudioEntry();
	const { projectId, resource, retainedResource, editActionRef, to, sections } =
		useStudioAudioResourceDetailController({
			resourceUid,
			type,
			section,
		});
	if (retainedResource !== undefined && section === "edit")
		return (
			<StudioAudioResourceEdit
				key={`${projectId}:${type}:${resourceUid}`}
				resource={retainedResource}
				type={type}
			/>
		);
	return (
		<StudioSectionPage
			contentMode={section === "delete" ? "viewport" : "scroll"}
			fillContent={section === "delete"}
			contentClassName={section === "delete" ? "p-3" : "mx-auto w-3/4"}
			header={
				<StudioSectionNavigation
					leading={
						<StudioHistoryBackButton
							from={studioEntry}
							to={type === "music" ? "./music" : "./sfx"}
							params={{
								projectId,
							}}
						/>
					}
					title={
						<StudioSectionTitle
							section={type === "music" ? "Track" : "SFX"}
							name={resource?.title ?? resourceUid}
							dataUi="StudioAudioResourceUidentity"
						/>
					}
					action={
						resource === undefined ? undefined : (
							<PrimaryButtonLink
								data-action={`edit ${type} ${resourceUid}`}
								from={studioEntry}
								ref={editActionRef}
								to={to}
								params={{
									projectId,
									resourceUid,
									sectionId: "edit",
								}}
								className="h-10 min-h-10 gap-2 px-3 py-2 text-sm"
							>
								<Pencil className="size-4" />
								Edit
							</PrimaryButtonLink>
						)
					}
				/>
			}
			secondaryNavigation={
				resource === undefined ? undefined : (
					<StudioSectionBar
						actions={
							<StudioAudioPreview
								key={`${projectId}:${type}:${resource.uid}`}
								resource={resource}
								type={type}
							/>
						}
					>
						{sections.map((tab) => (
							<Tooltip
								key={tab.id}
								content={`${tab.label} · ${formatForDisplay({
									key: tab.shortcut,
								})}`}
								placement="bottom"
							>
								<LinkButtonLink
									data-action={`open ${type} ${resourceUid} ${tab.id}`}
									from={studioEntry}
									to={to}
									params={{
										projectId,
										resourceUid,
										sectionId: tab.id,
									}}
									className={sectionLinkClassName}
									activeProps={{
										"data-ui-selected": true,
									}}
									inactiveProps={{
										"data-ui-selected": false,
									}}
								>
									<ShortcutLabel
										label={tab.label}
										shortcut={tab.shortcut}
									/>
								</LinkButtonLink>
							</Tooltip>
						))}
					</StudioSectionBar>
				)
			}
		>
			{match({
				resource,
				section,
			})
				.with(
					{
						resource: undefined,
					},
					() => (
						<Status
							dataUi="StudioAudioResourceNotFound"
							icon={FileQuestion}
							title="Audio not found"
						/>
					),
				)
				.with(
					{
						resource: P.nonNullable,
						section: "delete",
					},
					({ resource }) => (
						<StudioAudioResourceDelete
							key={`${projectId}:${type}:${resource.uid}`}
							resource={resource}
							type={type}
						/>
					),
				)
				.with(
					{
						resource: P.nonNullable,
					},
					({ resource }) => (
						<div
							data-ui="StudioAudioResourceView"
							className="grid min-w-0 gap-[var(--ak-viewport-gap)]"
						>
							<FormSectionDivider
								title={type === "music" ? "Track details" : "SFX details"}
							/>
							<div className="grid grid-cols-2 items-start gap-[var(--ak-viewport-gap)]">
								<section
									className="grid min-w-0 gap-3"
									data-ui="StudioAudioResourceMetadata"
								>
									<FormSectionDivider
										title="Metadata"
										variant="secondary"
										action={
											<LinkButtonLink
												data-action={`edit ${type} ${resourceUid}`}
												from={studioEntry}
												className="inline-flex items-center gap-1.5"
												to={to}
												params={{
													projectId,
													resourceUid,
													sectionId: "edit",
												}}
											>
												<Pencil className="size-4" />
												Edit
											</LinkButtonLink>
										}
									/>
									<StudioRootCard dataUi="StudioAudioResourceMetadataCard">
										<FactList>
											<Fact
												label="Name"
												value={resource.title}
											/>
											<Fact
												label="Size"
												value={formatByteSizeFn(resource.size)}
											/>
											<Fact
												label="ID"
												mono
												value={resource.uid}
											/>
											<StudioAudioResourceUsageFact
												resourceUid={resourceUid}
											/>
										</FactList>
									</StudioRootCard>
								</section>
							</div>
						</div>
					),
				)
				.exhaustive()}
		</StudioSectionPage>
	);
};
