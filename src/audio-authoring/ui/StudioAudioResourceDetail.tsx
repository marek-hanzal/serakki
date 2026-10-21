import { useStudioAudioResourceDetailController } from "~/audio-authoring/ui/useStudioAudioResourceDetailController";
import { useStudioEntry } from "~/studio-entry/ui/useStudioEntry";
import type { ProjectResourceSchema } from "~/project-authoring/schema/ProjectResourceSchema";
import { match, P } from "ts-pattern";
import { ShortcutLabel } from "~/ui/ui/ShortcutLabel";
import { StudioAudioPreviewPlayer } from "~/audio-authoring/ui/StudioAudioPreviewPlayer";
import { Overlay } from "~/ui/ui/Overlay";
import { formatForDisplay } from "@tanstack/react-hotkeys";
import { Tooltip } from "~/ui/ui/Tooltip";
import { FileQuestion, Pencil, ShieldAlert, ShieldCheck, Trash2, X } from "lucide-react";
import { useMemo } from "react";

import { useStudioAudioPreview } from "~/audio-authoring/ui/useStudioAudioPreview";
import { useStudioResourceMetadataEditController } from "~/resource-authoring/ui/useStudioResourceMetadataEditController";
import { useStudioAudioResourceDeleteController } from "~/audio-authoring/ui/useStudioAudioResourceDeleteController";
import { useStudioProject } from "~/authoring-session/ui/useStudioProject";
import { StudioHistoryBackButton } from "~/authoring-shell/ui/StudioHistoryBackButton";
import { StudioSectionBar } from "~/authoring-shell/ui/StudioSectionBar";
import { StudioSectionNavigation } from "~/authoring-shell/ui/StudioSectionNavigation";
import { StudioSectionPage } from "~/authoring-shell/ui/StudioSectionPage";
import { StudioFormSectionPage } from "~/studio-control/ui/StudioFormSectionPage";
import { StudioFormSectionDivider } from "~/studio-control/ui/StudioFormSectionDivider";
import { StudioTextControl } from "~/studio-control/ui/StudioTextControl";
import { readGameResourceUsagesFn } from "~/game-config-resource/fn/readGameResourceUsagesFn";

import { SfxEventPresentation } from "~/sfx-authoring/constant/SfxEventPresentation";
import { Tx } from "~/translation/ui/Tx";
import { useTranslator } from "~/translation/ui/useTranslator";
import { formatByteSizeFn } from "~/ui/fn/formatByteSizeFn";
import { sectionLinkClassName } from "~/ui/constant/sectionLinkClassName";
import { Button } from "~/ui/ui/Button";
import { DangerButton } from "~/ui/ui/DangerButton";
import { PrimaryButtonLink } from "~/ui/ui/PrimaryButtonLink";
import { LinkButton } from "~/ui/ui/LinkButton";
import { LinkButtonLink } from "~/ui/ui/LinkButtonLink";
import { Status } from "~/ui/ui/Status";
import { Fact } from "~/ui/ui/Fact";
import { FactList } from "~/ui/ui/FactList";
import { StudioRootCard } from "~/authoring-shell/ui/StudioRootCard";
import { StudioDraftUnavailableNotice } from "~/authoring-session/ui/StudioDraftUnavailableNotice";

const StudioAudioPreview = ({
	resource,
	type,
}: {
	readonly resource: ProjectResourceSchema.Type;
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

const StudioAudioResourceUsage = ({
	resourceUid,
	asFact = false,
}: {
	readonly resourceUid: string;
	readonly asFact?: boolean;
}) => {
	const project = useStudioProject();
	const translator = useTranslator();
	const usages = readGameResourceUsagesFn(project.config).filter(
		(usage) => usage.resourceUid === resourceUid,
	);
	const usageLabels = usages.map((usage) =>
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
				(usage) =>
					translator.textFn(
						SfxEventPresentation.find(({ event }) => event === usage.roleLabel)
							?.label ?? usage.roleLabel,
					),
			)
			.otherwise(() => translator.textFn("Playlist")),
	);
	if (asFact)
		return (
			<Fact
				label={translator.textFn("Usage")}
				value={
					usageLabels.length === 0 ? translator.textFn("Unused") : usageLabels.join(", ")
				}
			/>
		);
	return (
		<section
			data-ui="StudioAudioResourceUsage"
			className="grid gap-3"
		>
			<StudioFormSectionDivider title={translator.textFn("Usage")} />
			{usages.length === 0 ? (
				<p className="text-sm text-muted">
					<Tx label="Unused" />
				</p>
			) : (
				<ul className="ak-list grid">
					{usages.map((usage, index) => (
						<li
							className="ak-list-row p-3 text-sm"
							key={usage.path.join(".")}
						>
							{usageLabels[index]}
						</li>
					))}
				</ul>
			)}
		</section>
	);
};

const StudioAudioResourceEdit = ({
	resource,
	type,
}: {
	readonly resource: ProjectResourceSchema.Type;
	readonly type: "music" | "sfx";
}) => {
	const studioEntry = useStudioEntry();

	const project = useStudioProject();
	const translator = useTranslator();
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
						title={<h1 className="truncate text-xl font-semibold">{resource.uid}</h1>}
					/>
				}
			>
				<Status
					dataUi="StudioAudioResourceNotFound"
					icon={FileQuestion}
					title={translator.textFn("Audio not found")}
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
			title={<h1 className="truncate text-xl font-semibold">{resource.title}</h1>}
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
				className="grid w-full max-w-3xl gap-6"
				ref={controller.formRef}
			>
				{controller.missing ? <StudioDraftUnavailableNotice /> : null}
				<StudioTextControl
					name="title"
					label={translator.textFn("Name")}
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
	readonly resource: ProjectResourceSchema.Type;
	readonly type: "music" | "sfx";
}) => {
	const project = useStudioProject();
	const translator = useTranslator();
	const assigned = readGameResourceUsagesFn(project.config).some(
		(usage) => usage.resourceUid === resource.uid,
	);
	const controller = useStudioAudioResourceDeleteController({
		resourceUid: resource.uid,
		type,
	});
	return (
		<section
			data-ui="StudioAudioResourceDelete"
			className="grid gap-6"
		>
			<StudioFormSectionDivider title={translator.textFn("Delete audio")} />
			<Status
				dataUi="StudioAudioDeleteState"
				size="large"
				variant="flat"
				icon={assigned ? ShieldAlert : ShieldCheck}
				title={translator.textFn(
					assigned ? "This audio is still in use" : "This audio can be deleted",
				)}
				description={translator.textFn(
					assigned
						? "Deleting this audio also removes the assignments listed below."
						: "This audio is unused. Deleting it removes its file and metadata.",
				)}
				action={
					<DangerButton
						data-action={assigned ? "force delete audio" : "delete audio"}
						data-ui="StudioAudioDeleteOpen"
						onClick={controller.openFn}
					>
						{translator.textFn(assigned ? "Force delete…" : "Delete")}
					</DangerButton>
				}
			/>
			{assigned ? <StudioAudioResourceUsage resourceUid={resource.uid} /> : null}
			{controller.confirming ? (
				<Overlay onCloseFn={controller.cancelFn}>
					<div
						data-ui="StudioAudioDeleteDialog"
						className="grid w-full max-w-2xl gap-4 rounded-2xl border border-line-strong bg-modal p-6 text-foreground shadow-2xl"
					>
						<h2 className="text-lg font-semibold">
							{translator.textFn(assigned ? "Force delete audio?" : "Delete audio?")}
						</h2>
						<p className="text-sm leading-6 text-muted">
							<Tx label="Delete" />{" "}
							<strong className="text-foreground">{resource.title}</strong>
						</p>
						{assigned ? (
							<div className="max-h-52 overflow-y-auto overscroll-contain">
								<StudioAudioResourceUsage resourceUid={resource.uid} />
							</div>
						) : null}
						<p className="rounded-lg border border-error-border bg-error-surface p-3 text-sm leading-6 text-error-foreground">
							<Tx label="Deleting audio removes its file, metadata and assignments. This cannot be undone." />
						</p>
						{controller.error === undefined ? null : (
							<p className="text-sm text-error-foreground">
								{controller.error instanceof Error
									? controller.error.message
									: String(controller.error)}
							</p>
						)}
						<div className="mt-2 flex items-center justify-between gap-4">
							<LinkButton
								data-action="cancel audio deletion"
								className="inline-flex items-center gap-1.5"
								disabled={controller.deleting}
								onClick={controller.cancelFn}
							>
								<X className="size-4" />
								<Tx label="Cancel" />
							</LinkButton>
							<Button
								data-action={
									assigned
										? "confirm forced audio deletion"
										: "confirm audio deletion"
								}
								className="gap-1.5"
								disabled={controller.deleting}
								data-ui="StudioAudioDeleteConfirm"
								cursorIntent={controller.deleting ? "progress" : undefined}
								onClick={() => void controller.confirmFn()}
							>
								<Trash2 className="size-4" />
								{translator.textFn(assigned ? "Force delete" : "Delete")}
							</Button>
						</div>
					</div>
				</Overlay>
			) : null}
		</section>
	);
};

/** Shared Music/SFX detail keeps stable identity visible and metadata editing separate from audio playback. */
export const StudioAudioResourceDetail = ({
	resourceUid,
	type,
	section,
}: useStudioAudioResourceDetailController.Props) => {
	const studioEntry = useStudioEntry();
	const translator = useTranslator();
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
			contentClassName="mx-auto w-3/4"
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
						<h1
							className="truncate text-xl font-semibold"
							data-ui="StudioAudioResourceUidentity"
						>
							{resource?.title ?? resourceUid}
						</h1>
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
								<Tx label="Edit" />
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
								content={`${translator.textFn(tab.label)} · ${formatForDisplay({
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
										label={translator.textFn(tab.label)}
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
							title={translator.textFn("Audio not found")}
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
								title={translator.textFn(
									type === "music" ? "Music details" : "SFX details",
								)}
							/>
							<div className="grid grid-cols-2 items-start gap-[var(--ak-viewport-gap)]">
								<section
									className="grid min-w-0 gap-3"
									data-ui="StudioAudioResourceMetadata"
								>
									<StudioFormSectionDivider
										title={translator.textFn(
											type === "music" ? "Music" : "SFX",
										)}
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
												<Tx label="Edit" />
											</LinkButtonLink>
										}
									/>
									<StudioRootCard dataUi="StudioAudioResourceMetadataCard">
										<FactList>
											<Fact
												label={translator.textFn("Name")}
												value={resource.title}
											/>
											<Fact
												label={translator.textFn("Size")}
												value={formatByteSizeFn(resource.size)}
											/>
											<Fact
												label="ID"
												mono
												value={resource.uid}
											/>
											<StudioAudioResourceUsage
												resourceUid={resourceUid}
												asFact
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
