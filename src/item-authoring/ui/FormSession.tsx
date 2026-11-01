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
import { ItemSectionHelp } from "~/item-authoring/ui/ItemSectionHelp";
import { FormProvider } from "~/item-authoring/ui/FormProvider";
import { SectionNavigation } from "~/item-authoring/ui/SectionNavigation";
import type { OptionalCapability } from "~/item-authoring/type/OptionalCapability";
import type { SectionId } from "~/item-authoring/type/SectionId";
import { readSectionsFn } from "~/item-authoring/fn/readSectionsFn";
import { StudioHistoryBackButton } from "~/authoring-shell/ui/StudioHistoryBackButton";
import { useFormController } from "~/item-authoring/ui/useFormController";
import { NotFound } from "~/item-authoring/ui/NotFound";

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
	mergeIndex,
	outcomeSetIndex,
	outcomeRollIndex,
	outcomeIndex,
	lineUid,
	ruleSetUid,
	conditionUid,
	counterUid,
	reactionUid,
	influenceUid,
	productionUid,
	resourceUid,
	sectionId,
}: PropsWithChildren<{
	readonly defaultTitle?: string;
	readonly enableCapability?: OptionalCapability;
	readonly initialItem: ItemSchema.Type;
	readonly isNew: boolean;
	readonly create?: boolean;
	readonly inputIndex?: number;
	readonly ruleIndex?: number;
	readonly whenIndex?: number;
	readonly mergeIndex?: number;
	readonly outcomeSetIndex?: number;
	readonly outcomeRollIndex?: number;
	readonly outcomeIndex?: number;
	readonly lineUid?: string;
	readonly ruleSetUid?: string;
	readonly conditionUid?: string;
	readonly counterUid?: string;
	readonly reactionUid?: string;
	readonly influenceUid?: string;
	readonly productionUid?: string;
	readonly resourceUid?: string;
	readonly sectionId: SectionId;
}>) => {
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
		itemUid: initialItem.uid,
		isNew,
		sectionId,
		ruleSetUid,
		conditionUid,
		counterUid,
		reactionUid,
		influenceUid,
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
	const context = useMemo(
		() => ({
			...controller,
			isNew,
			create,
			inputIndex,
			ruleIndex,
			whenIndex,
			mergeIndex,
			outcomeSetIndex,
			outcomeRollIndex,
			outcomeIndex,
			lineUid,
			ruleSetUid,
			conditionUid,
			counterUid,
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
			mergeIndex,
			outcomeSetIndex,
			outcomeRollIndex,
			outcomeIndex,
			lineUid,
			ruleSetUid,
			conditionUid,
			counterUid,
			reactionUid,
			influenceUid,
			productionUid,
		],
	);
	const sections = readSectionsFn("form");
	const help = ItemSectionHelp[sectionId];
	const params = {
		projectId: project.projectId,
		itemUid: initialItem.uid,
	};
	if (controller.missing && !controller.isDirty) return <NotFound uid={initialItem.uid} />;
	return (
		<FormProvider value={context}>
			<section
				className="h-full min-h-0"
				data-ui="StudioItemForm"
				data-ui-item-section={sectionId}
				ref={controller.rootRef}
			>
				<StudioFormSectionPage
					confirmation={controller.confirmation}
					contentMode={sectionId === "artwork" ? "viewport" : "scroll"}
					discardFn={discardFn}
					error={controller.error}
					notice={
						controller.missing ? (
							<StudioDraftUnavailableNotice dataUi="StudioItemDeletedNotice" />
						) : undefined
					}
					rootCard={sectionId === "identity"}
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
								params={{
									...params,
									sectionId,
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
									"merges",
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
					{children}
				</StudioFormSectionPage>
			</section>
		</FormProvider>
	);
};
