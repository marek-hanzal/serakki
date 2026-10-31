import { Markdown } from "~/ui/ui/Markdown";
import { ImagePlus, Undo2 } from "lucide-react";
import { StudioResourceThumbnail } from "~/authoring-form/ui/StudioResourceThumbnail";
import { StudioFormCard } from "~/studio-control/ui/StudioFormCard";
import { StudioFormSection } from "~/studio-control/ui/StudioFormSection";
import { ProjectAvatarKeys } from "~/project-authoring/constant/ProjectAvatarKeys";
import { useProjectFormSession } from "~/project-authoring/ui/useProjectFormSession";
import { useProjectImagesSectionController } from "~/project-authoring/ui/useProjectImagesSectionController";

import { ItemSpotlight } from "~/ui/ui/ItemSpotlight";

interface ProjectImagesSectionProps extends useProjectImagesSectionController.Props {}

/** Edits eight stable About image roles through one project Image picker. */
export const ProjectImagesSection = (props: ProjectImagesSectionProps) => {
	const { form } = useProjectFormSession();
	const {
		avatarGridRef,
		imageResources,
		pickerOpen,
		openPickerFn,
		clearAvatarFn,
		closePickerFn,
		selectImageFn,
		canRestoreFocusFn,
		searchFn,
	} = useProjectImagesSectionController(props);
	return (
		<div className="grid gap-6">
			<StudioFormSection
				title="Hero image"
				description={
					<Markdown>
						{
							"The Image shown by the launcher and game shell. Choose one from this project.\n"
						}
					</Markdown>
				}
			>
				<StudioFormCard>
					<form.AppField name="hero">
						{(field) => (
							<field.ResourceField
								emptyLabel="No images match this search."
								label="Hero image"
								resourceType="image"
							/>
						)}
					</form.AppField>
				</StudioFormCard>
			</StudioFormSection>
			<StudioFormSection
				title="About avatars"
				description={
					<Markdown>
						{
							"Portraits revealed on the **About** page as a small easter egg.\n\nChoose project Images for any of the **eight** named slots. Empty slots stay unused; portraits appear on the **About** page in slot order.\n"
						}
					</Markdown>
				}
			>
				<StudioFormCard>
					<div
						className="grid grid-cols-4 gap-3"
						data-ui="StudioProjectAvatarGrid"
						ref={avatarGridRef}
					>
						{ProjectAvatarKeys.map((slot) => (
							<form.AppField
								key={slot}
								name={`avatars.${slot}`}
							>
								{(field) => (
									<div
										className="grid min-w-0 gap-2 rounded-xl border border-line bg-surface/60 p-3"
										data-ui="StudioProjectAvatarSlot"
										data-avatar-slot={slot}
									>
										<button
											data-action={`select avatar ${slot}`}
											className="grid min-h-36 min-w-0 place-items-center gap-2 rounded-lg border border-control-border bg-canvas/50 p-2 text-foreground hover:border-accent"
											data-ui="StudioProjectAvatarSelect"
											data-avatar-slot={slot}
											onClick={() => openPickerFn(slot)}
											type="button"
										>
											{field.state.value === "" ? (
												<ImagePlus className="size-8 text-muted" />
											) : (
												<StudioResourceThumbnail
													resourceUid={field.state.value}
													size="lg"
												/>
											)}
											<span className="font-mono text-sm font-semibold">
												{slot}
											</span>
											<span className="max-w-full truncate text-xs text-muted">
												{field.state.value || "No image selected"}
											</span>
										</button>
										{field.state.value === "" ? null : (
											<button
												data-action={`clear avatar ${slot}`}
												className="inline-flex items-center justify-center gap-1 rounded-lg px-2 py-1 text-xs text-muted hover:bg-surface-raised hover:text-foreground"
												data-ui="StudioProjectAvatarClear"
												data-avatar-slot={slot}
												onClick={() => clearAvatarFn(slot)}
												type="button"
											>
												<Undo2 className="size-3" />
												Clear
											</button>
										)}
									</div>
								)}
							</form.AppField>
						))}
					</div>
				</StudioFormCard>
			</StudioFormSection>
			{pickerOpen ? (
				<ItemSpotlight
					dataUi="StudioProjectAvatarPicker"
					emptyMessage="No images match this search."
					canRestoreFocusFn={canRestoreFocusFn}
					onCloseFn={closePickerFn}
					searchFn={searchFn}
					onSelectItemFn={selectImageFn}
					options={imageResources.map((resource) => ({
						artwork: (
							<StudioResourceThumbnail
								resourceUid={resource.uid}
								size="md"
							/>
						),
						itemUid: resource.uid,
						label: resource.title,
						secondary: resource.uid,
						terms: [
							resource.title,
							resource.uid,
						],
					}))}
					placement="viewport"
					placeholder="Search images..."
				/>
			) : null}
		</div>
	);
};
