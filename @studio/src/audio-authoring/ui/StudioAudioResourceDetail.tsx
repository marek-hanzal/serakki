import type { z } from "zod";
import { StudioDeleteDialog } from "~studio/authoring-shell/ui/StudioDeleteDialog";
import { StudioDeleteSection } from "~studio/authoring-shell/ui/StudioDeleteSection";
import { StudioReferenceRow } from "~studio/authoring-shell/ui/StudioReferenceRow";
import { StudioSectionTitle } from "~studio/authoring-shell/ui/StudioSectionTitle";
import { Scrollable } from "~studio/ui/ui/Scrollable";
import { useStudioAudioResourceDetailController } from "~studio/audio-authoring/ui/useStudioAudioResourceDetailController";
import { useStudioEntry } from "~studio/studio-entry/ui/useStudioEntry";
import type { ResourceProjectionSchema } from "~/game-config-resource/schema/ResourceProjectionSchema";
import { match, P } from "ts-pattern";
import { ShortcutLabel } from "~studio/ui/ui/ShortcutLabel";
import { StudioAudioPreviewPlayer } from "~studio/audio-authoring/ui/StudioAudioPreviewPlayer";
import { formatForDisplay } from "@tanstack/react-hotkeys";
import { Tooltip } from "~studio/ui/ui/Tooltip";
import { FileQuestion, Pencil } from "lucide-react";
import { useMemo } from "react";

import { useStudioAudioPreview } from "~studio/audio-authoring/ui/useStudioAudioPreview";
import { useStudioResourceMetadataEditController } from "~studio/resource-authoring/ui/useStudioResourceMetadataEditController";
import { useStudioAudioResourceDeleteController } from "~studio/audio-authoring/ui/useStudioAudioResourceDeleteController";
import { useStudioProject } from "~studio/authoring-session/ui/useStudioProject";
import { StudioHistoryBackButton } from "~studio/authoring-shell/ui/StudioHistoryBackButton";
import { StudioSectionBar } from "~studio/authoring-shell/ui/StudioSectionBar";
import { StudioSectionNavigation } from "~studio/authoring-shell/ui/StudioSectionNavigation";
import { StudioSectionPage } from "~studio/authoring-shell/ui/StudioSectionPage";
import { StudioFormSectionPage } from "~studio/studio-control/ui/StudioFormSectionPage";
import { StudioFormSectionDivider } from "~studio/studio-control/ui/StudioFormSectionDivider";
import { StudioTextControl } from "~studio/studio-control/ui/StudioTextControl";
import { readGameResourceUsagesFn } from "~/game-config-resource/fn/readGameResourceUsagesFn";

import { SfxEventPresentation } from "~studio/sfx-authoring/constant/SfxEventPresentation";
import { formatByteSizeFn } from "~studio/ui/fn/formatByteSizeFn";
import { sectionLinkClassName } from "~studio/ui/constant/sectionLinkClassName";
import { DangerButton } from "~studio/ui/ui/DangerButton";
import { PrimaryButtonLink } from "~studio/ui/ui/PrimaryButtonLink";
import { LinkButtonLink } from "~studio/ui/ui/LinkButtonLink";
import { Status } from "~studio/ui/ui/Status";
import { Fact } from "~studio/ui/ui/Fact";
import { FactList } from "~studio/ui/ui/FactList";
import { StudioRootCard } from "~studio/authoring-shell/ui/StudioRootCard";
import { StudioDraftUnavailableNotice } from "~studio/authoring-session/ui/StudioDraftUnavailableNotice";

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

const StudioAudioResourceEdit = ({
	resource,
	type,
}: {
	readonly resource: z.infer<typeof ResourceProjectionSchema>;
	readonly type: "music" | "sfx";
}) => {
	const studioEntry = useStudioEntry();

	const project = useStudioProject();
	const controller = useStudioResourceMetadataEditController({
		resource,
		type,
	});
	if (controller.missing && !controller.retainDraft)
		return (
			<StudioSectionPage
				header={
					<StudioSectionNavigation
						leading={
							<StudioHistoryBackButton
								from={studioEntry}
								to={type === "music" ? "./music" : "./sfx"}
								params={{
									projectId: project.projectId,
								}}
							/>
						}
						title={
							<StudioSectionTitle
								section={type === "music" ? "Track" : "SFX"}
								name={resource.uid}
							/>
						}
					/>
				}
			>
				<Status
					dataUi="StudioAudioResourceNotFound"
					icon={FileQuestion}
					title="Audio not found"
				/>
			</StudioSectionPage>
		);
	return (
		<StudioFormSectionPage
			confirmation={controller.confirmation}
			discardFn={controller.discardFn}
			error={controller.error}
			saveEnabled={controller.dirty && controller.canSave}
			saveFn={controller.saveFn}
			saving={controller.saving}
			title={
				<StudioSectionTitle
					section={type === "music" ? "Track" : "SFX"}
					name={resource.title}
				/>
			}
			leading={
				<StudioHistoryBackButton
					from={studioEntry}
					to={
						type === "music"
							? "./music/$resourceUid/$sectionId"
							: "./sfx/$resourceUid/$sectionId"
					}
					params={{
						projectId: project.projectId,
						resourceUid: resource.uid,
						sectionId: "view",
					}}
				/>
			}
		>
			<section
				data-ui="StudioAudioResourceEdit"
				className="grid w-full min-w-0 gap-6"
			>
				<StudioFormSectionDivider title={type === "music" ? "Edit track" : "Edit SFX"} />
				{controller.missing ? <StudioDraftUnavailableNotice /> : null}
				<StudioTextControl
					name="title"
					label="Name"
					value={controller.title}
					onChangeFn={controller.setTitleFn}
					error={controller.titleError}
				/>
			</section>
		</StudioFormSectionPage>
	);
};

const StudioAudioResourceDelete = ({
	resource,
	type,
}: {
	readonly resource: z.infer<typeof ResourceProjectionSchema>;
	readonly type: "music" | "sfx";
}) => {
	const project = useStudioProject();
	const usages = readGameResourceUsagesFn(project.config).filter(
		(usage) => usage.resourceUid === resource.uid,
	);
	const assigned = usages.length > 0;
	const controller = useStudioAudioResourceDeleteController({
		resourceUid: resource.uid,
		type,
	});
	const usageRows = assigned
		? usages.map((usage) => (
				<StudioReferenceRow
					key={usage.path.join(".")}
					title={usage.ownerLabel}
					detail={
						SfxEventPresentation.find(({ event }) => event === usage.roleLabel)
							?.label ?? usage.roleLabel
					}
				/>
			))
		: undefined;
	return (
		<>
			<StudioDeleteSection
				entity={type === "music" ? "track" : "sound effect"}
				dataUi="StudioAudioResourceDelete"
				stateDataUi="StudioAudioDeleteState"
				blockedCount={usages.length}
				title={assigned ? "This audio is still in use" : undefined}
				description={
					assigned
						? "Force delete also removes the assignments below."
						: "Nothing in the saved project uses this audio."
				}
				action={
					<DangerButton
						data-action={assigned ? "force delete audio" : "delete audio"}
						data-ui="StudioAudioDeleteOpen"
						onClick={controller.openFn}
					>
						{assigned ? "Force delete…" : "Delete"}
					</DangerButton>
				}
			>
				{usageRows}
			</StudioDeleteSection>
			{controller.confirming ? (
				<StudioDeleteDialog
					actionName="audio"
					confirmDataUi="StudioAudioDeleteConfirm"
					confirmLabel={assigned ? "Force delete" : "Delete"}
					dataUi="StudioAudioDeleteDialog"
					error={controller.error}
					force={assigned}
					name={resource.title}
					onCancelFn={controller.cancelFn}
					onConfirmFn={() => void controller.confirmFn()}
					pending={controller.deleting}
					title={assigned ? "Force delete audio?" : "Delete audio?"}
					warning={
						assigned
							? "This permanently deletes the audio and removes its assignments. This cannot be undone."
							: undefined
					}
				>
					{assigned ? (
						<Scrollable className="ak-list mt-3 grid max-h-52">{usageRows}</Scrollable>
					) : null}
				</StudioDeleteDialog>
			) : null}
		</>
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
							<StudioFormSectionDivider
								title={type === "music" ? "Track details" : "SFX details"}
							/>
							<div className="grid grid-cols-2 items-start gap-[var(--ak-viewport-gap)]">
								<section
									className="grid min-w-0 gap-3"
									data-ui="StudioAudioResourceMetadata"
								>
									<StudioFormSectionDivider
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
