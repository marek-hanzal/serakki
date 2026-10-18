import { useStudioEntry } from "~/editor-entry/ui/StudioEntry";
import type { ProjectResourceSchema } from "~/project-authoring/schema/ProjectResourceSchema";
import { match, P } from "ts-pattern";
import { ShortcutLabel } from "~/ui/ui/ShortcutLabel";
import { EditorAudioPreviewPlayer } from "~/audio-authoring/ui/EditorAudioPreviewPlayer";
import { Overlay } from "~/ui/ui/Overlay";
import { formatForDisplay } from "@tanstack/react-hotkeys";
import { resolvePath, useRouter } from "@tanstack/react-router";
import { Tooltip } from "~/ui/ui/Tooltip";
import { useSectionShortcuts } from "~/ui/ui/useSectionShortcuts";
import { FileQuestion, Pencil, ShieldAlert, ShieldCheck, Trash2, X } from "lucide-react";
import { useLayoutEffect, useMemo } from "react";

import { useEditorAudioPreview } from "~/audio-authoring/ui/useEditorAudioPreview";
import { useEditorResourceMetadataEditController } from "~/resource-authoring/ui/useEditorResourceMetadataEditController";
import { useEditorAudioResourceDeleteController } from "~/audio-authoring/ui/useEditorAudioResourceDeleteController";
import { useEditorProject } from "~/authoring-session/ui/useEditorProject";
import { EditorHistoryBackButton } from "~/authoring-shell/ui/EditorHistoryBackButton";
import { EditorSectionBar } from "~/authoring-shell/ui/EditorSectionBar";
import { EditorSectionNavigation } from "~/authoring-shell/ui/EditorSectionNavigation";
import { EditorSectionPage } from "~/authoring-shell/ui/EditorSectionPage";
import { useEditorShellNavigation } from "~/authoring-shell/ui/EditorShell";
import { useEditorEditShortcut } from "~/authoring-shell/ui/useEditorEditShortcut";
import { EditorFormSectionPage } from "~/editor-control/ui/EditorFormSectionPage";
import { EditorFormSectionDivider } from "~/editor-control/ui/EditorFormSectionDivider";
import { EditorTextControl } from "~/editor-control/ui/EditorValueControls";
import { readGameResourceUsagesFn } from "~/game-config-resource/fn/readGameResourceUsagesFn";

import { SfxEventPresentation } from "~/sfx-authoring/constant/SfxEventPresentation";
import { Tx } from "~/translation/ui/Tx";
import { useTranslator } from "~/translation/ui/useTranslator";
import { formatByteSizeFn } from "~/ui/fn/formatByteSizeFn";
import { sectionLinkClassName } from "~/ui/constant/SectionLinkClassName";
import { Button, DangerButton, PrimaryButtonLink } from "~/ui/ui/Button";
import { LinkButton, LinkButtonLink } from "~/ui/ui/LinkButton";
import { Status } from "~/ui/ui/Status";
import { Fact, FactList } from "~/ui/ui/FactList";
import { EditorRootCard } from "~/authoring-shell/ui/EditorRootCard";
import { EditorDraftUnavailableNotice } from "~/authoring-session/ui/EditorDraftUnavailableNotice";
import { useEditorRetainedSource } from "~/authoring-session/ui/useEditorRetainedSource";

interface EditorAudioResourceDetailProps {
	readonly resourceUid: string;
	readonly type: "music" | "sfx";
	readonly section: "view" | "edit" | "delete";
}

const AudioDetailSections = [
	{
		id: "view",
		label: "View",
		shortcut: "v",
	},
	{
		id: "delete",
		label: "Delete",
		shortcut: "d",
	},
] as const;

const EditorAudioPreview = ({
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
	const preview = useEditorAudioPreview({
		resourceUids,
		type,
	});
	return (
		<EditorAudioPreviewPlayer
			error={preview.playbackError}
			progress={preview.playbackProgress}
			playing={preview.playing}
			seekFn={(progress) => preview.seekPlaybackFn(resource.uid, progress)}
			toggleFn={() => preview.togglePlaybackFn(resource.uid)}
		/>
	);
};

const EditorAudioResourceUsage = ({
	resourceUid,
	asFact = false,
}: {
	readonly resourceUid: string;
	readonly asFact?: boolean;
}) => {
	const project = useEditorProject();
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
			data-ui="EditorAudioResourceUsage"
			className="grid gap-3"
		>
			<EditorFormSectionDivider title={translator.textFn("Usage")} />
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

const EditorAudioResourceEdit = ({
	resource,
	type,
}: {
	readonly resource: ProjectResourceSchema.Type;
	readonly type: "music" | "sfx";
}) => {
	const studioEntry = useStudioEntry();

	const project = useEditorProject();
	const translator = useTranslator();
	const controller = useEditorResourceMetadataEditController({
		resource,
		type,
	});
	if (controller.missing && !controller.retainDraft)
		return (
			<EditorSectionPage
				header={
					<EditorSectionNavigation
						leading={
							<EditorHistoryBackButton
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
					dataUi="EditorAudioResourceNotFound"
					icon={FileQuestion}
					title={translator.textFn("Audio not found")}
				/>
			</EditorSectionPage>
		);
	return (
		<EditorFormSectionPage
			confirmation={controller.confirmation}
			discardFn={controller.discardFn}
			error={controller.error}
			saveEnabled={controller.dirty && controller.canSave}
			saveFn={controller.saveFn}
			saving={controller.saving}
			title={<h1 className="truncate text-xl font-semibold">{resource.title}</h1>}
			leading={
				<EditorHistoryBackButton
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
				data-ui="EditorAudioResourceEdit"
				className="grid w-full max-w-3xl gap-6"
			>
				{controller.missing ? <EditorDraftUnavailableNotice /> : null}
				<EditorTextControl
					autoFocus
					label={translator.textFn("Name")}
					value={controller.title}
					onChangeFn={controller.setTitleFn}
					error={controller.titleError}
				/>
			</section>
		</EditorFormSectionPage>
	);
};

const EditorAudioResourceDelete = ({
	resource,
	type,
}: {
	readonly resource: ProjectResourceSchema.Type;
	readonly type: "music" | "sfx";
}) => {
	const project = useEditorProject();
	const translator = useTranslator();
	const assigned = readGameResourceUsagesFn(project.config).some(
		(usage) => usage.resourceUid === resource.uid,
	);
	const controller = useEditorAudioResourceDeleteController({
		resourceUid: resource.uid,
		type,
	});
	return (
		<section
			data-ui="EditorAudioResourceDelete"
			className="grid gap-6"
		>
			<EditorFormSectionDivider title={translator.textFn("Delete audio")} />
			<Status
				dataUi="EditorAudioDeleteState"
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
						data-ui="EditorAudioDeleteOpen"
						onClick={controller.openFn}
					>
						{translator.textFn(assigned ? "Force delete…" : "Delete")}
					</DangerButton>
				}
			/>
			{assigned ? <EditorAudioResourceUsage resourceUid={resource.uid} /> : null}
			{controller.confirming ? (
				<Overlay onCloseFn={controller.cancelFn}>
					<div
						data-ui="EditorAudioDeleteDialog"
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
								<EditorAudioResourceUsage resourceUid={resource.uid} />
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
								data-ui="EditorAudioDeleteConfirm"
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
export const EditorAudioResourceDetail = ({
	resourceUid,
	type,
	section,
}: EditorAudioResourceDetailProps) => {
	const studioEntry = useStudioEntry();

	const project = useEditorProject();
	const resource = project.resources.find(
		(candidate) => candidate.uid === resourceUid && candidate.type === type,
	);
	const retainedResource = useEditorRetainedSource(
		`${project.projectId}:${type}:${resourceUid}`,
		resource,
	);
	const translator = useTranslator();
	const editRef = useEditorEditShortcut();
	const to =
		type === "music" ? "./music/$resourceUid/$sectionId" : "./sfx/$resourceUid/$sectionId";
	const router = useRouter();
	const navigation = useEditorShellNavigation();
	const admitted = resource !== undefined && section !== "edit" && navigation.enabled;
	const owner = useMemo(
		() => ({
			active: false,
		}),
		[
			project.projectId,
			type,
			resourceUid,
			admitted,
			router,
			studioEntry,
		],
	);
	useLayoutEffect(() => {
		owner.active = true;
		return () => {
			owner.active = false;
		};
	}, [
		owner,
	]);
	useSectionShortcuts({
		enabled: admitted,
		options: AudioDetailSections,
		onSelectFn: (tab) => {
			if (!owner.active || !admitted || !navigation.canNavigateFn()) return;
			const routeId = resolvePath(studioEntry, to, "preserve");
			// Edit shares this route ID; its waiting target must retire View/Delete shortcuts before mount.
			if (
				!router
					.matchRoutes(router.state.location)
					.some(
						(match) =>
							match.routeId === routeId &&
							"projectId" in match.params &&
							match.params.projectId === project.projectId &&
							"resourceUid" in match.params &&
							match.params.resourceUid === resourceUid &&
							"sectionId" in match.params &&
							(match.params.sectionId === "view" ||
								match.params.sectionId === "delete"),
					)
			)
				return;
			void router.navigate({
				from: studioEntry,
				to,
				params: {
					projectId: project.projectId,
					resourceUid,
					sectionId: tab.id,
				},
			});
		},
	});
	if (retainedResource !== undefined && section === "edit")
		return (
			<EditorAudioResourceEdit
				key={`${project.projectId}:${type}:${resourceUid}`}
				resource={retainedResource}
				type={type}
			/>
		);
	return (
		<EditorSectionPage
			contentClassName="mx-auto w-3/4"
			header={
				<EditorSectionNavigation
					leading={
						<EditorHistoryBackButton
							from={studioEntry}
							to={type === "music" ? "./music" : "./sfx"}
							params={{
								projectId: project.projectId,
							}}
						/>
					}
					title={
						<h1
							className="truncate text-xl font-semibold"
							data-ui="EditorAudioResourceUidentity"
						>
							{resource?.title ?? resourceUid}
						</h1>
					}
					action={
						resource === undefined ? undefined : (
							<PrimaryButtonLink
								data-action={`edit ${type} ${resourceUid}`}
								from={studioEntry}
								ref={editRef}
								to={to}
								params={{
									projectId: project.projectId,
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
					<EditorSectionBar
						actions={
							<EditorAudioPreview
								key={`${project.projectId}:${type}:${resource.uid}`}
								resource={resource}
								type={type}
							/>
						}
					>
						{AudioDetailSections.map((tab) => (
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
										projectId: project.projectId,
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
					</EditorSectionBar>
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
							dataUi="EditorAudioResourceNotFound"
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
						<EditorAudioResourceDelete
							key={`${project.projectId}:${type}:${resource.uid}`}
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
							data-ui="EditorAudioResourceView"
							className="grid min-w-0 gap-[var(--ak-viewport-gap)]"
						>
							<EditorFormSectionDivider
								title={translator.textFn(
									type === "music" ? "Music details" : "SFX details",
								)}
							/>
							<div className="grid grid-cols-2 items-start gap-[var(--ak-viewport-gap)]">
								<section
									className="grid min-w-0 gap-3"
									data-ui="EditorAudioResourceMetadata"
								>
									<EditorFormSectionDivider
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
													projectId: project.projectId,
													resourceUid,
													sectionId: "edit",
												}}
											>
												<Pencil className="size-4" />
												<Tx label="Edit" />
											</LinkButtonLink>
										}
									/>
									<EditorRootCard dataUi="EditorAudioResourceMetadataCard">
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
											<EditorAudioResourceUsage
												resourceUid={resourceUid}
												asFact
											/>
										</FactList>
									</EditorRootCard>
								</section>
							</div>
						</div>
					),
				)
				.exhaustive()}
		</EditorSectionPage>
	);
};
