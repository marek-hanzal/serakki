import { Effect } from "effect";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { RuntimeIdentityFx } from "~/runtime-identity/context/RuntimeIdentityFx";
import { useStore } from "@tanstack/react-form";
import { useFormSession } from "~/item-authoring/ui/useFormSession";
import { useFormValidationFocus } from "~/item-authoring/ui/useFormValidationFocus";
import { createProductionFn } from "~/production-authoring/fn/createProductionFn";
import { setProductionDefaultFn } from "~/production-authoring/fn/setProductionDefaultFn";
import { ProductionFields } from "~/production-authoring/ui/ProductionFields";
import { ProductionLineOption } from "~/production-authoring/ui/ProductionLineOption";
import { readStudioFieldErrorFn } from "~/studio-control/fn/readStudioFieldErrorFn";
import { StudioCollectionSelector } from "~/studio-control/ui/StudioCollectionSelector";

/** Each slot has its own identity and settings while choosing an existing local definition. */
export const ProductionBindingsControl = () => {
	const { form, project, productionUid } = useFormSession();
	const lines = useStore(form.store, ({ values }) => values.lines ?? []);
	const conditions = useStore(form.store, ({ values }) => values.conditions);
	const ruleSets = useStore(form.store, ({ values }) => values.ruleSets);
	const logic = {
		conditions,
		ruleSets,
	};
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
					navigationCard
					count={productions.length}
					error={readStudioFieldErrorFn(field.state.meta.errors)}
					focusRequest={focusRequest}
					initialSelectedIndex={Math.max(
						0,
						productions.findIndex(({ uid }) => uid === productionUid),
					)}
					itemLabelFn={(index) =>
						lines.find(({ uid }) => uid === productions[index].lineUid)?.title ||
						`Production ${index + 1}`
					}
					itemSearchTermsFn={(index) => [
						productions[index].uid,
						productions[index].lineUid,
					]}
					renderItemContentFn={(index, label) => {
						const line = lines.find(({ uid }) => uid === productions[index].lineUid);
						return line === undefined ? (
							label
						) : (
							<ProductionLineOption
								logic={logic}
								line={line}
								label={label}
								items={project.config.itemById}
							/>
						);
					}}
					onAddFn={() =>
						field.pushValue(
							createProductionFn(
								RendererRuntime.runSync(
									Effect.flatMap(RuntimeIdentityFx, (identityFx) => identityFx),
								),
								form.state.values,
							),
						)
					}
					onDuplicateFn={(index) =>
						field.insertValue(index + 1, {
							...structuredClone(productions[index]),
							uid: RendererRuntime.runSync(
								Effect.flatMap(RuntimeIdentityFx, (identityFx) => identityFx),
							),
							default: false,
						})
					}
					onRemoveFn={(index) => field.removeValue(index)}
				>
					{(index) => (
						<ProductionFields
							form={form}
							fields={`production.lines[${index}]`}
							lines={lines}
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
