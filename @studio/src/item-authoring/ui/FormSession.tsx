import { ItemSectionDisableControl } from "~studio/item-authoring/ui/ItemSectionDisableControl";
import { ItemHeaderTitle } from "~studio/item-authoring/ui/ItemHeaderTitle";

import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import { useMemo, type PropsWithChildren } from "react";
import { match } from "ts-pattern";
import { useStudioProject } from "~studio/authoring-session/ui/useStudioProject";
import { StudioDraftUnavailableNotice } from "~studio/authoring-session/ui/StudioDraftUnavailableNotice";
import { useItemFormNavigation } from "~studio/item-authoring/ui/useItemFormNavigation";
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
	const { onInvalidSectionFn, onSavedFn, discardFn } = useItemFormNavigation({
		projectId: project.projectId,
		item: initialItem,
		isNew,
		sectionId,
		seed,
		selection,
	});
	const controller = useFormController({
		enableCapability,
		initialItem,
		isNew,
		create: seed.create,
		onInvalidSectionFn,
		onSavedFn,
	});
	const discardChangesFn = () => {
		const interactions = controller.form.state.values.interactions;
		const selected =
			interactions?.find(
				(interaction, index) =>
					index === selection.interactionIndex && interaction.on === sectionId,
			) ?? interactions?.find(({ on }) => on === sectionId);
		return discardFn(selected?.uid);
	};
	const context = useMemo(
		() => ({
			...controller,
			selection,
		}),
		[
			controller,
			selection,
		],
	);
	const section = ItemSections.find(({ value }) => value === sectionId) ?? ItemSections[0];
	const help = ItemSectionHelp[sectionId];
	const params = {
		projectId: project.projectId,
		itemUid: initialItem.uid,
	};
	if (controller.missing && !controller.isDirty) return <NotFound uid={initialItem.uid} />;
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
					confirmation={controller.confirmation}
					discardFn={discardChangesFn}
					error={controller.error}
					notice={
						controller.missing ? (
							<StudioDraftUnavailableNotice dataUi="StudioItemDeletedNotice" />
						) : undefined
					}
					rootCard={false}
					saveEnabled={!controller.missing && (isNew || controller.isDirty)}
					saveFn={controller.saveFn}
					saving={controller.isSaving}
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
									void discardChangesFn().catch(() => undefined);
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
						<controller.form.Subscribe
							selector={(state) =>
								[
									state.values.title,
									state.values.artwork,
								] as const
							}
						>
							{([title, artwork]) => (
								<ItemHeaderTitle
									materialUid={artwork.materialUid}
									title={title.trim() || (isNew ? "New" : initialItem.uid)}
								/>
							)}
						</controller.form.Subscribe>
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
