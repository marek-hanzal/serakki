import { MediaImage } from "~/resource-delivery/ui/MediaImage";
import { useStudioEntry } from "~/editor-entry/ui/useStudioEntry";
import { Effect, Option } from "effect";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { EditorResourceFiles } from "~/resource-authoring/service/EditorResourceFiles";
import { FileQuestion } from "lucide-react";

import { EditorFormSectionPage } from "~/editor-control/ui/EditorFormSectionPage";
import { EditorArtworkSectionHelp } from "~/artwork-authoring/ui/EditorArtworkSectionHelp";
import { EditorImageSectionHelp } from "~/image-authoring/ui/EditorImageSectionHelp";
import { EditorValueField } from "~/editor-control/ui/EditorValueField";
import { Mx } from "~/translation/ui/Mx";
import { Tx } from "~/translation/ui/Tx";
import { useTranslator } from "~/translation/ui/useTranslator";
import { EditorHistoryBackButton } from "~/authoring-shell/ui/EditorHistoryBackButton";
import { EditorSectionNavigation } from "~/authoring-shell/ui/EditorSectionNavigation";
import { EditorSectionPage } from "~/authoring-shell/ui/EditorSectionPage";
import { EditorTextControl } from "~/editor-control/ui/EditorTextControl";
import { useEditorVisualEditController } from "~/resource-authoring/ui/useEditorVisualEditController";
import { Status } from "~/ui/ui/Status";
import { ItemHeaderTitle } from "~/item-authoring/ui/ItemHeaderTitle";
import { EditorVisualDropZone } from "~/resource-authoring/ui/EditorVisualDropZone";
import { EditorDraftUnavailableNotice } from "~/authoring-session/ui/EditorDraftUnavailableNotice";

export const EditorVisualEdit = ({
	filter,
	query,
	resourceUid,
	type,
}: useEditorVisualEditController.Props) => {
	const studioEntry = useStudioEntry();

	const artwork = type === "artwork";
	const replacementCapability = Option.getOrUndefined(
		RendererRuntime.runSync(Effect.serviceOption(EditorResourceFiles)),
	);
	const translator = useTranslator();
	const controller = useEditorVisualEditController({
		filter,
		query,
		resourceUid,
		type,
	});
	if (!controller.resourceFound && !controller.retainDraft)
		return (
			<EditorSectionPage
				header={
					<EditorSectionNavigation
						leading={
							<EditorHistoryBackButton
								from={studioEntry}
								params={{
									projectId: controller.projectId,
								}}
								search={{
									filter,
									query,
								}}
								to={artwork ? "./artwork" : "./images"}
							/>
						}
						title={
							<h1 className="truncate text-xl font-semibold">
								<Tx label="Edit" /> {resourceUid}
							</h1>
						}
					/>
				}
			>
				<Status
					dataUi={artwork ? "EditorArtworkNotFound" : "EditorImageNotFound"}
					description={
						<Mx
							label={
								artwork
									? "Artwork missing description"
									: "Image missing description"
							}
						/>
					}
					icon={FileQuestion}
					title={translator.textFn(artwork ? "Artwork not found" : "Image not found")}
				/>
			</EditorSectionPage>
		);
	return (
		<EditorFormSectionPage
			confirmation={controller.confirmation}
			discardFn={controller.discardFn}
			error={controller.error}
			help={artwork ? EditorArtworkSectionHelp.edit : EditorImageSectionHelp.edit}
			saveEnabled={controller.dirty && controller.canSave}
			saveFn={controller.saveFn}
			saving={controller.saving}
			tabs={undefined}
			title={
				<ItemHeaderTitle
					resourceUids={[
						resourceUid,
					]}
					title={controller.title}
				/>
			}
			leading={
				<EditorHistoryBackButton
					from={studioEntry}
					to={
						artwork
							? "./artwork/$resourceUid/detail/overview"
							: "./images/$resourceUid/detail/overview"
					}
					params={{
						projectId: controller.projectId,
						resourceUid,
					}}
					search={{
						filter,
						query,
					}}
				/>
			}
		>
			<div
				className="grid w-full max-w-3xl gap-6"
				data-ui="EditorVisualEdit"
				ref={controller.formRef}
			>
				{controller.missing ? <EditorDraftUnavailableNotice /> : null}
				<EditorTextControl
					name="title"
					error={controller.titleError}
					label={translator.textFn("Title")}
					onChangeFn={controller.setTitleFn}
					value={controller.title}
				/>
				<EditorValueField
					as="div"
					label={translator.textFn("Image")}
					description={
						<Mx
							label={
								artwork
									? "Artwork image replacement help"
									: "Image editing replacement help"
							}
						/>
					}
				>
					{replacementCapability?.replaceResourceFx === undefined ? (
						controller.currentUrl !== undefined && (
							<MediaImage
								src={controller.currentUrl}
								className="max-h-64 object-contain"
								alt=""
							/>
						)
					) : (
						<EditorVisualDropZone
							dataUi={artwork ? "EditorArtworkImageDropZone" : "EditorImageDropZone"}
							currentUrl={controller.currentUrl}
							file={controller.file}
							onFileFn={controller.setFileFn}
						/>
					)}
				</EditorValueField>
			</div>
		</EditorFormSectionPage>
	);
};
