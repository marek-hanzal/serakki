import { useStudioEntry } from "~/editor-entry/ui/useStudioEntry";
import { useTemplateCommands } from "~/template-authoring/ui/useTemplateCommands";
import type { ProjectPayloadSchema } from "~/project-authoring/schema/ProjectPayloadSchema";
import { match } from "ts-pattern";
import { readTemplateDeleteBlockersFn } from "~/template-authoring/fn/readTemplateDeleteBlockersFn";
import { readTemplateDeleteBlockerLocationFn } from "~/template-authoring/fn/readTemplateDeleteBlockerLocationFn";
import { Status } from "~/ui/ui/Status";
import { TemplateSectionBar } from "~/template-authoring/ui/TemplateSectionBar";
import { DetailFact } from "~/item-authoring/ui/DetailFact";
import { DetailFacts } from "~/item-authoring/ui/DetailFacts";
import { DetailSection } from "~/item-authoring/ui/DetailSection";
import { EditorRootCard } from "~/authoring-shell/ui/EditorRootCard";
import { useEditorEditShortcut } from "~/authoring-shell/ui/useEditorEditShortcut";
import { ChevronRight, Copy, PanelsTopLeft, Pencil, ShieldCheck, ShieldAlert } from "lucide-react";
import { BoardGrid } from "~/board-authoring/ui/BoardGrid";
import { useEditorProject } from "~/authoring-session/ui/useEditorProject";
import { EditorItemThumbnail } from "~/authoring-form/ui/EditorItemThumbnail";
import { EditorSectionPage } from "~/authoring-shell/ui/EditorSectionPage";
import { EditorSectionNavigation } from "~/authoring-shell/ui/EditorSectionNavigation";
import { EditorHistoryBackButton } from "~/authoring-shell/ui/EditorHistoryBackButton";
import { ButtonLink } from "~/ui/ui/ButtonLink";
import { DangerButton } from "~/ui/ui/DangerButton";
import { PrimaryButtonLink } from "~/ui/ui/PrimaryButtonLink";
import { LinkButton } from "~/ui/ui/LinkButton";
import { useTranslator } from "~/translation/ui/useTranslator";

import type { GameDiagnosticSchema } from "~/game-config-diagnostic/schema/GameDiagnosticSchema";

const TemplateDeleteBlockerLink = ({
	blocker,
	project,
}: {
	readonly blocker: GameDiagnosticSchema.Type;
	readonly project: ProjectPayloadSchema.Type;
}) => {
	const studioEntry = useStudioEntry();

	const translator = useTranslator();
	const target = readTemplateDeleteBlockerLocationFn({
		config: project.config,
		path: blocker.path,
		translator,
	});
	if (target === undefined) return null;
	const className =
		"ak-list-row ak-list-row-interactive flex min-h-0 min-w-0 items-center justify-start gap-4 p-4 text-left";
	if (target.kind === "board") {
		return (
			<ButtonLink
				data-action="edit starting board"
				from={studioEntry}
				to="./project/form/$sectionId"
				params={{
					projectId: project.projectId,
					sectionId: "board",
				}}
				search={{
					space: target.space,
				}}
				className={className}
				data-ui="TemplateDeleteBlocker"
			>
				<span className="flex size-12 shrink-0 items-center justify-center rounded-lg bg-surface-raised text-accent">
					<PanelsTopLeft className="size-5" />
				</span>
				<span className="min-w-0 flex-1">
					<span className="block truncate text-sm font-semibold">
						{translator.textFn("Project")} · {translator.textFn("Board")}
					</span>
					<span className="mt-1 block text-xs leading-5 text-muted">
						{translator.textFn("Space")} {target.space}
					</span>
				</span>
				<ChevronRight className="size-5 shrink-0 text-subtle" />
			</ButtonLink>
		);
	}
	const { item, sectionId, sectionLabel } = target;
	return (
		<ButtonLink
			data-action={`edit item ${item.uid} ${sectionId}`}
			from={studioEntry}
			to="./editor/items/$itemUid/form/$sectionId"
			params={{
				projectId: project.projectId,
				itemUid: item.uid,
				sectionId,
			}}
			search={target.search}
			className={className}
			data-ui="TemplateDeleteBlocker"
		>
			<EditorItemThumbnail
				resourceUids={item.artwork.default}
				size="sm"
			/>
			<span className="min-w-0 flex-1">
				<span className="block truncate text-sm font-semibold">
					{item.title || item.uid} · {sectionLabel}
				</span>
				<span className="mt-1 block text-xs leading-5 text-muted">{target.location}</span>
			</span>
			<ChevronRight className="size-5 shrink-0 text-subtle" />
		</ButtonLink>
	);
};

export const TemplateDetail = ({
	templateUid,
	section,
}: {
	readonly templateUid: string;
	readonly section: "general" | "board" | "delete";
}) => {
	const studioEntry = useStudioEntry();

	const project = useEditorProject();
	const template = project.config.templates?.find((entry) => entry.uid === templateUid);
	const translator = useTranslator();
	const references = readTemplateDeleteBlockersFn(project.config, templateUid);
	const { pendingUid, error, copyFn, deleteFn } = useTemplateCommands({
		project,
	});
	const pending = pendingUid !== undefined;
	const editActionRef = useEditorEditShortcut();

	if (template === undefined)
		return <p className="p-6">{translator.textFn("Template not found.")}</p>;
	return (
		<EditorSectionPage
			contentClassName={section === "delete" ? "mx-auto w-full" : "mx-auto w-3/4"}
			secondaryNavigation={
				<TemplateSectionBar
					actions={
						section === "delete" ? undefined : (
							<LinkButton
								data-action={`duplicate template ${templateUid}`}
								className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap"
								cursorIntent={pending ? "progress" : undefined}
								data-ui="TemplateDuplicate"
								disabled={pending}
								onClick={() => void copyFn(templateUid)}
							>
								<Copy className="size-4" />
								{translator.textFn("Copy")}
							</LinkButton>
						)
					}
					section={section}
					projectId={project.projectId}
					templateUid={templateUid}
					destination="detail"
				/>
			}
			header={
				<EditorSectionNavigation
					leading={
						<EditorHistoryBackButton
							from={studioEntry}
							to="./templates"
							params={{
								projectId: project.projectId,
							}}
						/>
					}
					title={<h1 className="text-xl font-semibold">{template.title}</h1>}
					action={
						section === "delete" ? undefined : (
							<div className="flex gap-2">
								<PrimaryButtonLink
									data-action={`edit template ${template.uid}`}
									from={studioEntry}
									ref={editActionRef}
									className="h-10 min-h-10 gap-2 px-3 py-2 text-sm"
									to="./templates/$templateUid/form/$sectionId"
									params={{
										projectId: project.projectId,
										templateUid: template.uid,
										sectionId: section === "board" ? "board" : "general",
									}}
								>
									<Pencil className="mr-2 size-4" />
									{translator.textFn("Edit")}
								</PrimaryButtonLink>
							</div>
						)
					}
				/>
			}
		>
			<div
				className="mx-auto grid max-w-[90rem] gap-6"
				data-ui="TemplateDetail"
			>
				{error === undefined ? null : <p className="text-danger">{error}</p>}
				{section === "delete" ? (
					<section
						className="grid gap-3"
						data-ui="TemplateDeleteSection"
					>
						<Status
							dataUi="TemplateDeleteState"
							size="large"
							variant="flat"
							icon={references.length > 0 ? ShieldAlert : ShieldCheck}
							title={translator.textFn(
								references.length > 0
									? "This template cannot be deleted yet"
									: "This template can be deleted",
							)}
							description={
								references.length > 0
									? `${references.length} ${translator.textFn(
											references.length === 1
												? "reference must be removed first."
												: "references must be removed first.",
										)}`
									: translator.textFn(
											"Deleting this template removes its saved board layout from the project.",
										)
							}
							action={
								references.length > 0 ? undefined : (
									<DangerButton
										data-action={`delete template ${templateUid}`}
										disabled={pending}
										onClick={() => void deleteFn(templateUid)}
									>
										{translator.textFn("Delete")}
									</DangerButton>
								)
							}
						/>
						{references.length > 0 ? (
							<div
								className="ak-list grid gap-2"
								data-ui="TemplateDeleteBlockers"
							>
								{references.map((reference) => (
									<TemplateDeleteBlockerLink
										blocker={reference}
										key={reference.path.join(".")}
										project={project}
									/>
								))}
							</div>
						) : null}
					</section>
				) : null}
				{match(section)
					.with("general", () => (
						<EditorRootCard dataUi="TemplateGeneralDetail">
							<DetailSection title={translator.textFn("General")}>
								<DetailFacts columns={2}>
									<DetailFact
										label={translator.textFn("Title")}
										value={template.title}
									/>
									<DetailFact
										label="UID"
										value={<code>{template.uid}</code>}
									/>
									<DetailFact
										label={translator.textFn("Capacity")}
										value={`${template.width} × ${template.height} = ${template.width * template.height}`}
									/>
									<DetailFact
										label={translator.textFn("Items")}
										value={template.board.length}
									/>
								</DetailFacts>
							</DetailSection>
						</EditorRootCard>
					))
					.with("board", () => (
						<EditorRootCard dataUi="TemplateBoardDetail">
							<BoardGrid
								mode="detail"
								cells={template.board}
								width={template.width}
								height={template.height}
								items={project.config.itemById}
								projectId={project.projectId}
							/>
						</EditorRootCard>
					))
					.with("delete", () => null)
					.exhaustive()}
			</div>
		</EditorSectionPage>
	);
};
