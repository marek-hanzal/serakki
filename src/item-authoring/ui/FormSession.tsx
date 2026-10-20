import { useStudioEntry } from "~/editor-entry/ui/useStudioEntry";
import { useItemSectionShortcuts } from "~/item-authoring/ui/useItemSectionShortcuts";
import { ItemSectionDisableControl } from "~/item-authoring/ui/ItemSectionDisableControl";
import { ItemHeaderTitle } from "~/item-authoring/ui/ItemHeaderTitle";
import { readCanonicalItemArtworkFn } from "~/item-authoring/fn/readCanonicalItemArtworkFn";
import { useTranslator } from "~/translation/ui/useTranslator";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import { useMemo, type PropsWithChildren } from "react";
import { match } from "ts-pattern";
import { useEditorProject } from "~/authoring-session/ui/useEditorProject";
import { EditorDraftUnavailableNotice } from "~/authoring-session/ui/EditorDraftUnavailableNotice";
import { useItemFormNavigation } from "~/item-authoring/ui/useItemFormNavigation";
import { EditorSectionBar } from "~/authoring-shell/ui/EditorSectionBar";
import { EditorPageHelp } from "~/authoring-shell/ui/EditorPageHelp";
import { EditorFormSectionPage } from "~/editor-control/ui/EditorFormSectionPage";
import { ItemSectionHelp } from "~/item-authoring/ui/ItemSectionHelp";
import { FormProvider } from "~/item-authoring/ui/FormProvider";
import { SectionLink } from "~/item-authoring/ui/SectionLink";
import type { OptionalCapability } from "~/item-authoring/type/OptionalCapability";
import type { SectionId } from "~/item-authoring/type/SectionId";
import { readSectionsFn } from "~/item-authoring/fn/readSectionsFn";
import { EditorHistoryBackButton } from "~/authoring-shell/ui/EditorHistoryBackButton";
import { useFormController } from "~/item-authoring/ui/useFormController";
import { NotFound } from "~/item-authoring/ui/NotFound";

/** Owns navigation, controller state, tabs, and save presentation for one item form lifecycle. */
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
	productionLineUid,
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
	readonly productionLineUid?: string;
	readonly resourceUid?: string;
	readonly sectionId: SectionId;
}>) => {
	const studioEntry = useStudioEntry();

	const translator = useTranslator();
	const project = useEditorProject();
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
			productionLineUid,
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
			productionLineUid,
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
				data-ui="EditorItemForm"
				data-ui-item-section={sectionId}
				ref={controller.rootRef}
			>
				<EditorFormSectionPage
					confirmation={controller.confirmation}
					contentMode={sectionId === "artwork" ? "viewport" : "scroll"}
					discardFn={discardFn}
					error={controller.error}
					notice={
						controller.missing ? (
							<EditorDraftUnavailableNotice dataUi="EditorItemDeletedNotice" />
						) : undefined
					}
					rootCard={sectionId === "identity"}
					saveEnabled={!controller.missing && (isNew || controller.isDirty)}
					saveFn={controller.saveFn}
					saving={controller.isSaving}
					leading={
						isNew ? (
							<EditorHistoryBackButton
								from={studioEntry}
								to="./editor/items/list"
								params={{
									projectId: params.projectId,
								}}
							/>
						) : (
							<EditorHistoryBackButton
								from={studioEntry}
								to="./editor/items/$itemUid/detail/$sectionId"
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
									resourceUids={readCanonicalItemArtworkFn(artwork).default}
									title={
										title.trim() ||
										(isNew ? translator.textFn("New item") : initialItem.uid)
									}
								/>
							)}
						</controller.form.Subscribe>
					}
					secondaryNavigation={
						<EditorSectionBar
							actions={match(sectionId)
								.with(
									"production",
									"merges",
									"lifetime",
									"units",
									"interval",
									(capability) => (
										<ItemSectionDisableControl capability={capability} />
									),
								)
								.otherwise(() => undefined)}
							help={help === undefined ? undefined : <EditorPageHelp {...help} />}
						>
							{sections.map((candidate) => (
								<SectionLink
									defaultTitle={defaultTitle}
									key={candidate.id}
									create={create}
									itemUid={params.itemUid}
									projectId={params.projectId}
									resourceUid={resourceUid}
									section={candidate}
								/>
							))}
						</EditorSectionBar>
					}
				>
					{children}
				</EditorFormSectionPage>
			</section>
		</FormProvider>
	);
};
