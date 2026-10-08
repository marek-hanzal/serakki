import { EditorDraftUnavailableNotice } from "~/authoring-session/ui/EditorDraftUnavailableNotice";
import { TemplateSectionBar } from "~/template-authoring/ui/TemplateSectionBar";
import { EditorFormCard } from "~/editor-control/ui/EditorFormCard";
import { useNavigate } from "@tanstack/react-router";
import { BoardGrid } from "~/board-authoring/ui/BoardGrid";
import { EditorFormSectionPage } from "~/editor-control/ui/EditorFormSectionPage";
import { EditorHistoryBackButton } from "~/authoring-shell/ui/EditorHistoryBackButton";
import { EditorTextControl, EditorNumberControl } from "~/editor-control/ui/EditorValueControls";
import { useTranslator } from "~/translation/ui/useTranslator";
import { useTemplateFormController } from "~/template-authoring/ui/useTemplateFormController";
import type { TemplateSchema } from "~/board-template/schema/TemplateSchema";
import { SizeSchema } from "~/item-location/schema/SizeSchema";

export const TemplateForm = ({
	template,
	section,
}: {
	readonly template?: TemplateSchema.Type;
	readonly section: "general" | "board";
}) => {
	const navigateFn = useNavigate();
	const translator = useTranslator();
	const unsavedChanges = useEditorUnsavedChangesOwner();
	const controller = useTemplateFormController({
		template,
		onSavedFn: (templateUid) =>
			navigateFn({
				to: "/editor/$projectId/templates/$templateUid/detail/$sectionId",
				params: {
					projectId: controller.project.projectId,
					templateUid,
					sectionId: section,
				},
				replace: true,
			}),
	});
	const { project, value, setValueFn, touchFieldFn, dirty, saving, saveFn, error, issues } =
		controller;
	const dimensions = SizeSchema.safeParse({
		width: value.width,
		height: value.height,
	});
	const fieldErrorFn = (name: string) => issues.find((issue) => issue.path[0] === name)?.message;
	if (controller.missing && !controller.retainDraft)
		return <p>{translator.textFn("Template not found.")}</p>;
	return (
		<EditorFormSectionPage
			confirmation={controller.confirmation}
			secondaryNavigation={
				<TemplateSectionBar
					section={section}
					projectId={project.projectId}
					{...(template === undefined
						? {
								destination: "new" as const,
							}
						: {
								destination: "form" as const,
								templateUid: template.uid,
							})}
				/>
			}
			leading={
				template === undefined ? (
					<EditorHistoryBackButton
						to="/editor/$projectId/templates"
						params={{
							projectId: project.projectId,
						}}
					/>
				) : (
					<EditorHistoryBackButton
						to="/editor/$projectId/templates/$templateUid/detail/$sectionId"
						params={{
							projectId: project.projectId,
							templateUid: template.uid,
							sectionId: section,
						}}
					/>
				)
			}
			title={
				<h1 className="text-xl font-semibold">
					{template?.title ?? translator.textFn("New template")}
				</h1>
			}
			discardFn={async () => {
				if (!(await unsavedChanges.requestLeaveFn())) return;
				if (template === undefined || controller.missing) {
					await navigateFn({
						to: "/editor/$projectId/templates",
						params: {
							projectId: project.projectId,
						},
						replace: true,
					});
				} else {
					await navigateFn({
						to: "/editor/$projectId/templates/$templateUid/detail/$sectionId",
						params: {
							projectId: project.projectId,
							templateUid: template.uid,
							sectionId: section,
						},

						replace: true,
					});
				}
			}}
			saveEnabled={controller.canSave && (dirty || template === undefined)}
			saveFn={saveFn}
			saving={saving}
			error={error}
			notice={
				controller.missing ? (
					<EditorDraftUnavailableNotice dataUi="TemplateDeletedNotice" />
				) : undefined
			}
			rootCard={false}
		>
			<div
				className="grid w-full gap-6"
				data-ui="TemplateForm"
			>
				<div className="grid min-w-0 gap-6">
					{section === "general" ? (
						<EditorFormCard>
							<EditorTextControl
								autoFocus
								label={translator.textFn("Title")}
								value={value.title}
								error={fieldErrorFn("title")}
								onChangeFn={(title) => {
									touchFieldFn("title");
									setValueFn({
										...value,
										title,
									});
								}}
							/>
							<div className="grid grid-cols-2 gap-4">
								<EditorNumberControl
									label={translator.textFn("Width")}
									value={value.width}
									min={1}
									error={fieldErrorFn("width")}
									onChangeFn={(width) => {
										touchFieldFn("width");
										setValueFn({
											...value,
											width,
										});
									}}
								/>
								<EditorNumberControl
									label={translator.textFn("Height")}
									value={value.height}
									min={1}
									error={fieldErrorFn("height")}
									onChangeFn={(height) => {
										touchFieldFn("height");
										setValueFn({
											...value,
											height,
										});
									}}
								/>
							</div>
						</EditorFormCard>
					) : (
						<>
							{fieldErrorFn("board") === undefined ? null : (
								<p className="text-danger">{fieldErrorFn("board")}</p>
							)}
							{dimensions.success ? (
								<BoardGrid
									mode="edit"
									cells={value.board}
									width={dimensions.data.width}
									height={dimensions.data.height}
									onCellsChangeFn={(board) => {
										touchFieldFn("board");
										setValueFn({
											...value,
											board: [
												...board,
											],
										});
									}}
								/>
							) : null}
						</>
					)}
				</div>
			</div>
		</EditorFormSectionPage>
	);
};
import { useEditorUnsavedChangesOwner } from "~/authoring-session/ui/useEditorUnsavedChangesRegistration";
