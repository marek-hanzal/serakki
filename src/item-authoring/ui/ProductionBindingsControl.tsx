import { Effect } from "effect";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { RuntimeIdentityFx } from "~/runtime-identity/context/RuntimeIdentityFx";
import { useStore } from "@tanstack/react-form";
import { useContext } from "react";
import { Factory } from "lucide-react";
import { useFormSession } from "~/item-authoring/ui/useFormSession";
import { useFormValidationFocus } from "~/item-authoring/ui/useFormValidationFocus";
import { createProductionFn } from "~/production-authoring/fn/createProductionFn";
import { setProductionDefaultFn } from "~/production-authoring/fn/setProductionDefaultFn";
import { ProductionFields } from "~/production-authoring/ui/ProductionFields";
import { ProductionLineOption } from "~/production-authoring/ui/ProductionLineOption";
import { readStudioFieldErrorFn } from "~/studio-control/fn/readStudioFieldErrorFn";
import { StudioCollectionSelector } from "~/studio-control/ui/StudioCollectionSelector";
import { StudioFormPanelsContext } from "~/studio-control/ui/StudioFormPanelsContext";

/** Each Production owns its recipe; copying replaces both immutable identities. */
export const ProductionBindingsControl = () => {
	const { form, project, productionUid } = useFormSession();
	const panels = useContext(StudioFormPanelsContext);
	const ownerItem = useStore(form.store, ({ values }) => values);
	const productions = useStore(form.store, ({ values }) => values.production?.lines ?? []);
	const focusRequest = useFormValidationFocus(productions);
	return (
		<form.AppField
			name="production.lines"
			mode="array"
		>
			{(field) => (
				<StudioCollectionSelector
					dataUi="StudioProductionBindingsCollection"
					label="Production"
					panel={
						panels === undefined
							? undefined
							: {
									initialOpen: productionUid !== undefined,
									title: "Production",
									openLabel: "View production",
									openAction: "open production list",
									entryTitle: "Production",
									createLabel: "Create production",
									icon: Factory,
								}
					}
					addChoiceTitle="Create production"
					count={productions.length}
					error={readStudioFieldErrorFn(field.state.meta.errors)}
					focusRequest={focusRequest}
					initialSelectedIndex={Math.max(
						0,
						productions.findIndex(({ uid }) => uid === productionUid),
					)}
					itemLabelFn={(index) =>
						productions[index].line.title || `Production ${index + 1}`
					}
					itemSearchTermsFn={(index) => [
						productions[index].uid,
						productions[index].line.uid,
					]}
					renderItemContentFn={(index, label) => (
						<ProductionLineOption
							ownerItem={ownerItem}
							line={productions[index].line}
							label={label}
							items={project.config.itemById}
						/>
					)}
					onAddFn={() =>
						field.pushValue(
							createProductionFn(
								RendererRuntime.runSync(
									Effect.flatMap(RuntimeIdentityFx, (identityFx) => identityFx),
								),
								RendererRuntime.runSync(
									Effect.flatMap(RuntimeIdentityFx, (identityFx) => identityFx),
								),
							),
						)
					}
					onDuplicateFn={(index) => {
						const copy = structuredClone(productions[index]);
						field.insertValue(index + 1, {
							...copy,
							uid: RendererRuntime.runSync(
								Effect.flatMap(RuntimeIdentityFx, (identityFx) => identityFx),
							),
							line: {
								...copy.line,
								uid: RendererRuntime.runSync(
									Effect.flatMap(RuntimeIdentityFx, (identityFx) => identityFx),
								),
							},
							default: false,
						});
					}}
					onMoveFn={(from, to) => field.moveValue(from, to)}
					onRemoveFn={(index) => field.removeValue(index)}
				>
					{(index) => (
						<ProductionFields
							form={form}
							fields={`production.lines[${index}]`}
							onDefaultChangeFn={(value) =>
								form.setFieldValue(
									"production.lines",
									setProductionDefaultFn(productions, index, value),
								)
							}
						/>
					)}
				</StudioCollectionSelector>
			)}
		</form.AppField>
	);
};
