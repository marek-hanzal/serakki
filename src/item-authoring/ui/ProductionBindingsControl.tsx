import { Effect } from "effect";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { RuntimeIdentityFx } from "~/runtime-identity/context/RuntimeIdentityFx";
import { useStore } from "@tanstack/react-form";
import { useContext, useState } from "react";
import { Factory, Sparkles, Workflow } from "lucide-react";
import { useFormSession } from "~/item-authoring/ui/useFormSession";
import { useFormValidationFocus } from "~/item-authoring/ui/useFormValidationFocus";
import { createProductionFn } from "~/production-authoring/fn/createProductionFn";
import { duplicateLineFn } from "~/production-authoring/fn/duplicateLineFn";
import type { ProductionDraft } from "~/production-authoring/type/ProductionDraft";
import { ProductionFields } from "~/production-authoring/ui/ProductionFields";
import { ProductionLineOption } from "~/production-authoring/ui/ProductionLineOption";
import { readStudioFieldErrorFn } from "~/studio-control/fn/readStudioFieldErrorFn";
import { StudioCollectionSelector } from "~/studio-control/ui/StudioCollectionSelector";
import { StudioFormPanelsContext } from "~/studio-control/ui/StudioFormPanelsContext";

/** Each Production Line owns its recipe and immutable identity. */
export const ProductionBindingsControl = () => {
	const { form, project, productionUid } = useFormSession();
	const panels = useContext(StudioFormPanelsContext);
	const ownerItem = useStore(form.store, ({ values }) => values);
	const productions = useStore(form.store, ({ values }) => values.production?.lines ?? []);
	const focusRequest = useFormValidationFocus(productions);
	const [initialOutcomesUid, setInitialOutcomesUidFn] = useState<string>();
	const addProductionFn = (
		start: createProductionFn.Start,
		appendFn: (production: ProductionDraft.Production) => void,
	) => {
		const uid = RendererRuntime.runSync(
			Effect.flatMap(RuntimeIdentityFx, (identityFx) => identityFx),
		);
		setInitialOutcomesUidFn(start === "outcomes" ? uid : undefined);
		appendFn(createProductionFn(uid, start));
	};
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
									createLabel: "Create Production action",
									icon: Factory,
								}
					}
					addChoiceTitle="Create Production action"
					count={productions.length}
					error={readStudioFieldErrorFn(field.state.meta.errors)}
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
					addOptions={[
						{
							id: "outcomes",
							label: "Outcomes",
							description: "Start with direct outcomes and no inputs.",
							icon: <Sparkles className="size-5" />,
							onSelectFn: () => addProductionFn("outcomes", field.pushValue),
						},
						{
							id: "line",
							label: "Line",
							description: "Set up a recipe with inputs and outcomes.",
							icon: <Workflow className="size-5" />,
							onSelectFn: () => addProductionFn("line", field.pushValue),
						},
					]}
					onEntrySelectFn={() => setInitialOutcomesUidFn(undefined)}
					onDuplicateFn={(index) =>
						field.insertValue(
							index + 1,
							duplicateLineFn(
								productions[index],
								RendererRuntime.runSync(
									Effect.flatMap(RuntimeIdentityFx, (identityFx) => identityFx),
								),
							),
						)
					}
					onMoveFn={(from, to) => field.moveValue(from, to)}
					onRemoveFn={(index) => {
						const uid = form.getFieldValue("production.lines")?.[index]?.uid;
						if (
							uid !== undefined &&
							form.getFieldValue("production.defaultLineUid") === uid
						)
							form.setFieldValue("production.defaultLineUid", undefined, {
								dontValidate: true,
							});
						field.removeValue(index);
					}}
				>
					{(index) => {
						const line = productions[index];
						return (
							<ProductionFields
								form={form}
								fields={`production.lines[${index}]`}
								line={line}
								initialOutcomesOpen={line.uid === initialOutcomesUid}
								isDefault={ownerItem.production?.defaultLineUid === line.uid}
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
								onDefaultChangeFn={(value) =>
									form.setFieldValue("production.defaultLineUid", (current) => {
										if (value) return line.uid;
										return current === line.uid ? undefined : current;
									})
								}
							/>
						);
					}}
				</StudioCollectionSelector>
			)}
		</form.AppField>
	);
};
