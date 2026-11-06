import { useStudioEntry } from "~/studio-entry/ui/useStudioEntry";
import { useItemSectionShortcuts } from "~/item-authoring/ui/useItemSectionShortcuts";
import { ItemSectionDisableControl } from "~/item-authoring/ui/ItemSectionDisableControl";
import { ItemHeaderTitle } from "~/item-authoring/ui/ItemHeaderTitle";

import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import { useMemo, type PropsWithChildren } from "react";
import { match } from "ts-pattern";
import { useStudioProject } from "~/authoring-session/ui/useStudioProject";
import { StudioDraftUnavailableNotice } from "~/authoring-session/ui/StudioDraftUnavailableNotice";
import { useItemFormNavigation } from "~/item-authoring/ui/useItemFormNavigation";
import { StudioSectionBar } from "~/authoring-shell/ui/StudioSectionBar";
import { StudioPageHelp } from "~/authoring-shell/ui/StudioPageHelp";
import { StudioFormSectionPage } from "~/studio-control/ui/StudioFormSectionPage";
import { StudioFormSectionDivider } from "~/studio-control/ui/StudioFormSectionDivider";
import { StudioFormDetailPanel } from "~/studio-control/ui/StudioFormDetailPanel";
import { Image, ArrowRight } from "lucide-react";
import { Button } from "~/ui/ui/Button";
import { ItemSectionIcons } from "~/item-authoring/constant/ItemSectionIcons";
import { ItemSectionHelp } from "~/item-authoring/ui/ItemSectionHelp";
import { FormProvider } from "~/item-authoring/ui/FormProvider";
import { SectionNavigation } from "~/item-authoring/ui/SectionNavigation";
import type { OptionalCapability } from "~/item-authoring/type/OptionalCapability";
import type { FormSelection } from "~/item-authoring/type/FormSelection";
import type { SectionId } from "~/item-authoring/type/SectionId";
import { readSectionsFn } from "~/item-authoring/fn/readSectionsFn";
import { StudioHistoryBackButton } from "~/authoring-shell/ui/StudioHistoryBackButton";
import { useFormController } from "~/item-authoring/ui/useFormController";
import { NotFound } from "~/item-authoring/ui/NotFound";
import { ArtworkFormPreview } from "~/item-authoring/ui/ArtworkFormPreview";
import { StudioFormPanels } from "~/studio-control/ui/StudioFormPanels";

interface FormSessionProps extends PropsWithChildren, FormSelection {
	readonly defaultTitle?: string;
	readonly enableCapability?: OptionalCapability;
	readonly initialItem: ItemSchema.Type;
	readonly isNew: boolean;
	readonly create?: boolean;
	readonly resourceUid?: string;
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
	whenIndex,
	interactionIndex,
	outcomeSetIndex,
	outcomeRollIndex,
	outcomeIndex,
	lineUid,
	ruleSetUid,
	conditionUid,
	counterUid,
	counterBound,
	reactionUid,
	influenceUid,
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
		counterBound,
		reactionUid,
		influenceUid,
		productionUid,
		defaultTitle,
		create,
		resourceUid,
	});
	const controller = useFormController({
		enableCapability,
		initialItem,
		isNew,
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
			isNew,
			create,
			inputIndex,
			ruleIndex,
			whenIndex,
			interactionIndex,
			outcomeSetIndex,
			outcomeRollIndex,
			outcomeIndex,
			lineUid,
			ruleSetUid,
			conditionUid,
			counterUid,
			counterBound,
			reactionUid,
			influenceUid,
			productionUid,
		}),
		[
			controller,
			isNew,
			create,
			inputIndex,
			ruleIndex,
			whenIndex,
			interactionIndex,
			outcomeSetIndex,
			outcomeRollIndex,
			outcomeIndex,
			lineUid,
			ruleSetUid,
			conditionUid,
			counterUid,
			counterBound,
			reactionUid,
			influenceUid,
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
	const rootList = sectionId === "apply" || sectionId === "receive" || sectionId === "reactions";
	const sectionHeading = (
		<StudioFormSectionDivider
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
									title={title.trim() || (isNew ? "New item" : initialItem.uid)}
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
									"lifetime",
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
						{rootList ? null : sectionHeading}
						{children}
						{sectionId === "artwork" ? (
							<StudioFormDetailPanel
								title="Artwork preview"
								fill
								icon={Image}
								selectionKey="artwork-preview"
								triggerFn={(openFn) => (
									<Button
										data-action="open artwork preview"
										onClick={openFn}
										className="w-full justify-start gap-3"
									>
										<Image className="size-4 text-accent" />
										View artwork
										<ArrowRight className="ml-auto size-4 text-accent" />
									</Button>
								)}
							>
								{() => <ArtworkFormPreview />}
							</StudioFormDetailPanel>
						) : null}
					</StudioFormPanels>
				</StudioFormSectionPage>
			</section>
		</FormProvider>
	);
};
