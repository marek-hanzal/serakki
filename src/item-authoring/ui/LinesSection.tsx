import { Effect } from "effect";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { RuntimeIdentityFx } from "~/runtime-identity/context/RuntimeIdentityFx";
import { useStore } from "@tanstack/react-form";
import { createLineFn } from "~/production-authoring/fn/createLineFn";
import { duplicateLineFn } from "~/production-authoring/fn/duplicateLineFn";
import { ProductionLineOption } from "~/production-authoring/ui/ProductionLineOption";
import { LineFields } from "~/production-authoring/ui/LineFields";
import { StudioCollectionSelector } from "~/studio-control/ui/StudioCollectionSelector";
import { readStudioFieldErrorFn } from "~/studio-control/fn/readStudioFieldErrorFn";
import { readCapabilityRelatedTermsFn } from "~/item-authoring/fn/readCapabilityRelatedTermsFn";
import { useFormSession } from "~/item-authoring/ui/useFormSession";
import { useFormValidationFocus } from "~/item-authoring/ui/useFormValidationFocus";

/** Local definitions stay available independently of the capabilities that use them. */
export const LinesSection = () => {
	const { form, project, lineUid } = useFormSession();
	const lines = useStore(form.store, ({ values }) => values.lines ?? []);
	const conditions = useStore(form.store, ({ values }) => values.conditions);
	const ruleSets = useStore(form.store, ({ values }) => values.ruleSets);
	const logic = {
		conditions,
		ruleSets,
	};
	const focusRequest = useFormValidationFocus(lines);
	return (
		<form.AppField
			name="lines"
			mode="array"
		>
			{(field) => (
				<StudioCollectionSelector
					dataUi="StudioLinesCollection"
					label="Lines"
					navigationCard
					count={lines.length}
					error={readStudioFieldErrorFn(field.state.meta.errors)}
					focusRequest={focusRequest}
					initialSelectedIndex={Math.max(
						0,
						lines.findIndex(({ uid }) => uid === lineUid),
					)}
					itemLabelFn={(index) => lines[index].title || `Line ${index + 1}`}
					itemSearchTermsFn={(index) => [
						lines[index].uid,
						lines[index].description ?? "",
					]}
					itemRelatedSearchTermsFn={(index) =>
						readCapabilityRelatedTermsFn(lines[index], project.config, logic)
					}
					renderItemContentFn={(index, label) => (
						<ProductionLineOption
							logic={logic}
							items={project.config.itemById}
							line={lines[index]}
							label={label}
						/>
					)}
					onAddFn={() =>
						field.pushValue(
							createLineFn(
								"",
								"",
								RendererRuntime.runSync(
									Effect.flatMap(RuntimeIdentityFx, (identityFx) => identityFx),
								),
								form.state.values,
							),
						)
					}
					onDuplicateFn={(index) =>
						field.insertValue(
							index + 1,
							duplicateLineFn(
								lines[index],
								RendererRuntime.runSync(
									Effect.flatMap(RuntimeIdentityFx, (identityFx) => identityFx),
								),
							),
						)
					}
					onRemoveFn={(index) => field.removeValue(index)}
				>
					{(index) => (
						<LineFields
							form={form}
							fields={`lines[${index}]`}
							label={null}
						/>
					)}
				</StudioCollectionSelector>
			)}
		</form.AppField>
	);
};
