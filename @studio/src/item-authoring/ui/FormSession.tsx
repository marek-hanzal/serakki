// long-file: 267 lines; one Item form lifecycle: section navigation, form controller binding and its page chrome stay one composition.
import { useStudioEntry } from "~studio/studio-entry/ui/useStudioEntry";
import { useItemSectionShortcuts } from "~studio/item-authoring/ui/useItemSectionShortcuts";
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
import { FormSectionDivider } from "~/primitive/ui/FormSectionDivider";
import { ItemSectionIcons } from "~studio/item-authoring/constant/ItemSectionIcons";
import { ItemSectionHelp } from "~studio/item-authoring/ui/ItemSectionHelp";
import { FormProvider } from "~studio/item-authoring/ui/FormProvider";
import { SectionNavigation } from "~studio/item-authoring/ui/SectionNavigation";
import type { OptionalCapability } from "~studio/item-authoring/type/OptionalCapability";
import type { FormSelection } from "~studio/item-authoring/type/FormSelection";
import type { SectionId } from "~studio/item-authoring/type/SectionId";
import { readSectionsFn } from "~studio/item-authoring/fn/readSectionsFn";
import { StudioHistoryBackButton } from "~studio/authoring-shell/ui/StudioHistoryBackButton";
import { useFormController } from "~studio/item-authoring/ui/useFormController";
import { NotFound } from "~studio/item-authoring/ui/NotFound";
import { StudioFormPanels } from "~studio/studio-control/ui/StudioFormPanels";

interface FormSessionProps extends PropsWithChildren, FormSelection {
	readonly defaultTitle?: string;
	readonly enableCapability?: OptionalCapability;
	readonly initialItem: ItemSchema.Type;
	readonly isNew: boolean;
	readonly create?: boolean;
	readonly resourceUid?: number;
	readonly sectionId: SectionId;
}

/** Owns navigation, controller state, section menus, and save presentation for one item form lifecycle. */
export const FormSession = ({
	children,
	defaultTitle,
	enableCapability,
	initialItem,
	isNew,
	create,
	inputIndex,
	ruleIndex,
	interactionIndex,
	interactionBranch,
	outcomeSetIndex,
	outcomeRollIndex,
	outcomeIndex,
	ruleSetUid,
	conditionUid,
	counterUid,
	intervalUid,
	productionUid,
	resourceUid,
	sectionId,
}: FormSessionProps) => {
	const studioEntry = useStudioEntry();

	const project = useStudioProject();
	useItemSectionShortcuts({
		enabled: true,
		destination: "form",
		itemUid: initialItem.uid,
		projectId: project.projectId,
		sections: readSectionsFn("form"),
		search: {
			defaultTitle,
			create,
			resourceUid,
		},
	});
	const { onInvalidSectionFn, onSavedFn, discardFn } = useItemFormNavigation({
		projectId: project.projectId,
		item: initialItem,
		isNew,
		sectionId,
		interactionIndex,
		ruleSetUid,
		conditionUid,
		counterUid,
		intervalUid,
		productionUid,
		defaultTitle,
		create,
		resourceUid,
	});
	const controller = useFormController({
		enableCapability,
		initialItem,
		isNew,
		create,
		onInvalidSectionFn,
		onSavedFn,
	});
	const discardChangesFn = () => {
		const interactions = controller.form.state.values.interactions;
		const selected =
			interactions?.find(
				(interaction, index) => index === interactionIndex && interaction.on === sectionId,
			) ?? interactions?.find(({ on }) => on === sectionId);
		return discardFn(selected?.uid);
	};
	const context = useMemo(
		() => ({
			...controller,
			inputIndex,
			ruleIndex,
			interactionIndex,
			interactionBranch,
			outcomeSetIndex,
			outcomeRollIndex,
			outcomeIndex,
			ruleSetUid,
			conditionUid,
			counterUid,
			intervalUid,
			productionUid,
		}),
		[
			controller,
			inputIndex,
			ruleIndex,
			interactionIndex,
			interactionBranch,
			outcomeSetIndex,
			outcomeRollIndex,
			outcomeIndex,
			ruleSetUid,
			conditionUid,
			counterUid,
			intervalUid,
			productionUid,
		],
	);
	const sections = readSectionsFn("form");
	const section = sections.find(({ id }) => id === sectionId);
	const sectionTitle = match(sectionId)
		.with("identity", () => "Item detail")
		.with("conditions", () => "Condition")
		.otherwise(() => section?.label ?? "Item detail");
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
			title={sectionTitle}
			icon={ItemSectionIcons[sectionId]}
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
								from={studioEntry}
								to="./items/list"
								params={{
									projectId: params.projectId,
								}}
							/>
						) : (
							<StudioHistoryBackButton
								from={studioEntry}
								to="./items/$itemUid/detail/$sectionId"
								onFallbackFn={() => {
									void discardChangesFn().catch(() => undefined);
								}}
								params={{
									...params,
									sectionId,
								}}
								search={{
									interaction: interactionIndex,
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
								defaultTitle={defaultTitle}
								create={create}
								itemUid={params.itemUid}
								projectId={params.projectId}
								resourceUid={resourceUid}
								sections={sections}
								sectionId={sectionId}
							/>
						</StudioSectionBar>
					}
				>
					<StudioFormPanels
						key={sectionId}
						title={sectionTitle}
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
