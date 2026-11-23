import { useStudioUidCreation } from "~studio/authoring-session/ui/useStudioUidCreation";
import { useStore } from "@tanstack/react-form";
import { useContext } from "react";
import { Factory } from "lucide-react";
import { useFormSession } from "~studio/item-authoring/ui/useFormSession";
import { useFormValidationFocus } from "~studio/item-authoring/ui/useFormValidationFocus";
import { createProductionFn } from "~studio/production-authoring/fn/createProductionFn";
import { duplicateLineFn } from "~studio/production-authoring/fn/duplicateLineFn";
import type { ProductionDraft } from "~studio/production-authoring/type/ProductionDraft";
import { ProductionFields } from "~studio/production-authoring/ui/ProductionFields";
import { ProductionLineOption } from "~studio/production-authoring/ui/ProductionLineOption";
import { readStudioFieldErrorFn } from "~studio/studio-control/fn/readStudioFieldErrorFn";
import { StudioCollectionSelector } from "~studio/studio-control/ui/StudioCollectionSelector";
import { StudioFormPanelsContext } from "~studio/studio-control/ui/StudioFormPanelsContext";

/** Each Production Line owns its recipe and immutable identity. */
export const ProductionBindingsControl = () => {
	const {
		form,
		project,
		selection: { productionUid },
	} = useFormSession();
	const creation = useStudioUidCreation();
	const panels = useContext(StudioFormPanelsContext);
	const ownerItem = useStore(form.store, ({ values }) => values);
	const productions = useStore(form.store, ({ values }) => values.production?.lines ?? []);
	const focusRequest = useFormValidationFocus(productions);
	const addProductionFn = (appendFn: (production: ProductionDraft.Production) => void) =>
		creation.createFn((uid) => {
			if (form.state.values !== ownerItem) return false;
			appendFn(createProductionFn(uid));
		});
	return (
		<form.AppField
			name="production.lines"
			mode="array"
		>
			{(field) => (
				<StudioCollectionSelector
					dataUi="StudioProductionBindingsCollection"
					label="Production Lines"
					panel={
						panels === undefined
							? undefined
							: {
									initialOpen: productionUid !== undefined,
									title: "Production",
									openLabel: "View Production Lines",
									openAction: "open production list",
									entryTitle: "Production Line",
									createLabel: "Create Production recipe",
									icon: Factory,
								}
					}
					count={productions.length}
					error={creation.error ?? readStudioFieldErrorFn(field.state.meta.errors)}
					focusRequest={focusRequest}
					initialSelectedIndex={Math.max(
						0,
						productions.findIndex(({ uid }) => uid === productionUid),
					)}
					itemLabelFn={(index) =>
						productions[index].title || `Production Line ${index + 1}`
					}
					itemSearchTermsFn={(index) => [
						productions[index].uid,
					]}
					renderItemContentFn={(index, label) => (
						<ProductionLineOption
							ownerItem={ownerItem}
							line={productions[index]}
							label={label}
							items={project.config.itemById}
						/>
					)}
					onAddFn={() => addProductionFn(field.pushValue)}
					onDuplicateFn={(index) =>
						creation.createFn((uid) => {
							if (form.state.values !== ownerItem) return false;
							field.insertValue(index + 1, duplicateLineFn(productions[index], uid));
						})
					}
					onMoveFn={(from, to) => field.moveValue(from, to)}
					onRemoveFn={field.removeValue}
				>
					{(index) => {
						const line = productions[index];
						return (
							<ProductionFields
								form={form}
								fields={`production.lines[${index}]`}
								line={line}
								onLineChangeFn={(change) =>
									form.setFieldValue(`production.lines[${index}]`, (current) =>
										current?.uid === line.uid
											? {
													...current,
													...change,
												}
											: current,
									)
								}
							/>
						);
					}}
				</StudioCollectionSelector>
			)}
		</form.AppField>
	);
};
