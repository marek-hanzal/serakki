import { ItemSectionDisableControl } from "~studio/item-authoring/ui/ItemSectionDisableControl";
import { ItemHeaderTitle } from "~studio/item-authoring/ui/ItemHeaderTitle";

import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import type { PropsWithChildren } from "react";
import { match } from "ts-pattern";
import { useStudioProject } from "~studio/authoring-session/ui/useStudioProject";
import { StudioSectionBar } from "~studio/authoring-shell/ui/StudioSectionBar";
import { StudioPageHelp } from "~studio/authoring-shell/ui/StudioPageHelp";
import { StudioFormSectionPage } from "~studio/studio-control/ui/StudioFormSectionPage";
import { FormSectionDivider } from "~studio/studio-control/ui/FormSectionDivider";
import { ItemSectionHelp } from "~studio/item-authoring/ui/ItemSectionHelp";
import { FormProvider } from "~studio/item-authoring/ui/FormProvider";
import { SectionNavigation } from "~studio/item-authoring/ui/SectionNavigation";
import type { OptionalCapability } from "~studio/item-authoring/type/OptionalCapability";
import type { FormSelection } from "~studio/item-authoring/type/FormSelection";
import type { ItemFormSeed } from "~studio/item-authoring/type/ItemFormSeed";
import { ItemSections } from "~studio/item-authoring/constant/ItemSections";
import type { SectionId } from "~studio/item-authoring/type/SectionId";
import { StudioHistoryBackButton } from "~studio/authoring-shell/ui/StudioHistoryBackButton";
import { useFormController } from "~studio/item-authoring/ui/useFormController";
import { NotFound } from "~studio/item-authoring/ui/NotFound";
import { StudioFormPanels } from "~studio/studio-control/ui/StudioFormPanels";

interface FormSessionProps extends PropsWithChildren {
	readonly enableCapability?: OptionalCapability;
	readonly initialItem: ItemSchema.Type;
	readonly isNew: boolean;
	readonly seed: ItemFormSeed;
	readonly selection: FormSelection;
	readonly sectionId: SectionId;
}

/** Owns navigation, controller state, section menus, and save presentation for one item form lifecycle. */
export const FormSession = ({
	children,
	enableCapability,
	initialItem,
	isNew,
	seed,
	selection,
	sectionId,
}: FormSessionProps) => {
	const project = useStudioProject();
	const controller = useFormController({
		enableCapability,
		initialItem,
		isNew,
		sectionId,
		seed,
		selection,
	});
	const context = {
		...controller,
		selection,
	};
	const section = ItemSections.find(({ value }) => value === sectionId) ?? ItemSections[0];
	const help = ItemSectionHelp[sectionId];
	const params = {
		projectId: project.projectId,
		itemUid: initialItem.uid,
	};
	if (controller.missing && !controller.dirty && !controller.pending)
		return <NotFound uid={initialItem.uid} />;
	const rootList = match(sectionId)
		.with("apply", "receive", "interval", () => true)
		.otherwise(() => false);
	const sectionHeading = (
		<FormSectionDivider
			title={section.title}
			icon={section.icon}
		/>
	);
	return (
		<FormProvider value={context}>
			<section
				className="h-full min-h-0"
				data-ui="StudioItemForm"
				data-ui-item-section={sectionId}
				ref={controller.rootRef}
			>
				<StudioFormSectionPage
					layout="workspace"
					contentMode="viewport"
					draft={controller}
					rootCard={false}
					leading={
						isNew ? (
							<StudioHistoryBackButton
								to="/studio/$projectId/items/list"
								params={{
									projectId: params.projectId,
								}}
							/>
						) : (
							<StudioHistoryBackButton
								to="/studio/$projectId/items/$itemUid/detail/$sectionId"
								onFallbackFn={() => {
									controller.discardFn();
								}}
								params={{
									...params,
									sectionId,
								}}
								search={{
									interaction: selection.interactionIndex,
								}}
							/>
						)
					}
					title={
						<ItemHeaderTitle
							materialUid={controller.value.artwork.materialUid}
							title={
								controller.value.title.trim() || (isNew ? "New" : initialItem.uid)
							}
						/>
					}
					secondaryNavigation={
						<StudioSectionBar
							actions={match(sectionId)
								.with(
									"production",
									"apply",
									"receive",
									"interval",
									(capability) => (
										<ItemSectionDisableControl capability={capability} />
									),
								)
								.otherwise(() => undefined)}
							help={help === undefined ? undefined : <StudioPageHelp {...help} />}
						>
							<SectionNavigation
								mode="form"
								itemUid={params.itemUid}
								sectionId={sectionId}
								seed={seed}
							/>
						</StudioSectionBar>
					}
				>
					<StudioFormPanels
						key={sectionId}
						title={section.title}
						rootList={rootList}
					>
						{rootList || sectionId === "artwork" ? null : sectionHeading}
						{children}
					</StudioFormPanels>
				</StudioFormSectionPage>
			</section>
		</FormProvider>
	);
};
