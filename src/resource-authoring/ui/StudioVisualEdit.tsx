import { MediaImage } from "~/resource-delivery/ui/MediaImage";
import { useStudioEntry } from "~/studio-entry/ui/useStudioEntry";
import { Effect, Option } from "effect";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { StudioResourceFiles } from "~/resource-authoring/service/StudioResourceFiles";
import { FileQuestion } from "lucide-react";

import { StudioFormSectionPage } from "~/studio-control/ui/StudioFormSectionPage";
import { StudioArtworkSectionHelp } from "~/artwork-authoring/ui/StudioArtworkSectionHelp";
import { StudioImageSectionHelp } from "~/image-authoring/ui/StudioImageSectionHelp";
import { StudioValueField } from "~/studio-control/ui/StudioValueField";
import { Mx } from "~/translation/ui/Mx";
import { Tx } from "~/translation/ui/Tx";
import { useTranslator } from "~/translation/ui/useTranslator";
import { StudioHistoryBackButton } from "~/authoring-shell/ui/StudioHistoryBackButton";
import { StudioSectionNavigation } from "~/authoring-shell/ui/StudioSectionNavigation";
import { StudioSectionPage } from "~/authoring-shell/ui/StudioSectionPage";
import { StudioTextControl } from "~/studio-control/ui/StudioTextControl";
import { useStudioVisualEditController } from "~/resource-authoring/ui/useStudioVisualEditController";
import { Status } from "~/ui/ui/Status";
import { ItemHeaderTitle } from "~/item-authoring/ui/ItemHeaderTitle";
import { StudioVisualDropZone } from "~/resource-authoring/ui/StudioVisualDropZone";
import { StudioDraftUnavailableNotice } from "~/authoring-session/ui/StudioDraftUnavailableNotice";

export const StudioVisualEdit = ({
	filter,
	query,
	resourceUid,
	type,
}: useStudioVisualEditController.Props) => {
	const studioEntry = useStudioEntry();

	const artwork = type === "artwork";
	const replacementCapability = Option.getOrUndefined(
		RendererRuntime.runSync(Effect.serviceOption(StudioResourceFiles)),
	);
	const translator = useTranslator();
	const controller = useStudioVisualEditController({
		filter,
		query,
		resourceUid,
		type,
	});
	if (!controller.resourceFound && !controller.retainDraft)
		return (
			<StudioSectionPage
				header={
					<StudioSectionNavigation
						leading={
							<StudioHistoryBackButton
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
					dataUi={artwork ? "StudioArtworkNotFound" : "StudioImageNotFound"}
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
			</StudioSectionPage>
		);
	return (
		<StudioFormSectionPage
			confirmation={controller.confirmation}
			discardFn={controller.discardFn}
			error={controller.error}
			help={artwork ? StudioArtworkSectionHelp.edit : StudioImageSectionHelp.edit}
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
				<StudioHistoryBackButton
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
				data-ui="StudioVisualEdit"
				ref={controller.formRef}
			>
				{controller.missing ? <StudioDraftUnavailableNotice /> : null}
				<StudioTextControl
					name="title"
					error={controller.titleError}
					label={translator.textFn("Title")}
					onChangeFn={controller.setTitleFn}
					value={controller.title}
				/>
				<StudioValueField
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
						<StudioVisualDropZone
							dataUi={artwork ? "StudioArtworkImageDropZone" : "StudioImageDropZone"}
							currentUrl={controller.currentUrl}
							file={controller.file}
							onFileFn={controller.setFileFn}
						/>
					)}
				</StudioValueField>
			</div>
		</StudioFormSectionPage>
	);
};
