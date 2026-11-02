import { useStore } from "@tanstack/react-form";
import { Effect } from "effect";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { readConstantConditionUidFn } from "~/condition/fn/readConstantConditionUidFn";
import { RuntimeIdentityFx } from "~/runtime-identity/context/RuntimeIdentityFx";
import { MoveFields } from "~/item-move/ui/MoveFields";
import { useFormSession } from "~/item-authoring/ui/useFormSession";
import { useFormValidationIssues } from "~/item-authoring/ui/useFormValidationIssues";
import { useFormValidationFocus } from "~/item-authoring/ui/useFormValidationFocus";
import { readStudioFieldErrorFn } from "~/studio-control/fn/readStudioFieldErrorFn";
import { readStudioFormValidationIssuesFn } from "~/studio-control/fn/readStudioFormValidationIssuesFn";
import { StudioCollectionSelector } from "~/studio-control/ui/StudioCollectionSelector";

/** Profiles belong to the shared Item draft; their calling Lines own execution. */
export const MovesSection = () => {
	const { form, moveUid } = useFormSession();
	const ownerItem = useStore(form.store, ({ values }) => values);
	const values = ownerItem.moves;
	const issues = useFormValidationIssues(values);
	const focusRequest = useFormValidationFocus(values);
	const freshUidFn = () =>
		RendererRuntime.runSync(Effect.flatMap(RuntimeIdentityFx, (identityFx) => identityFx));
	return (
		<form.AppField
			name="moves"
			mode="array"
		>
			{(field) => (
				<StudioCollectionSelector
					key={moveUid}
					dataUi="StudioItemMovesCollection"
					label="Move"
					count={values.length}
					navigationCard
					initialSelectedIndex={Math.max(
						0,
						values.findIndex(({ uid }) => uid === moveUid),
					)}
					focusRequest={focusRequest}
					error={readStudioFieldErrorFn(field.state.meta.errors)}
					itemLabelFn={(index) => values[index].title || `Move ${index + 1}`}
					itemSearchTermsFn={(index) => {
						const move = values[index];
						return [
							move.uid,
							move.title,
							move.enable,
							move.disable,
							JSON.stringify(move.target ?? "Wander"),
							...ownerItem.conditions
								.filter(({ uid }) => uid === move.enable || uid === move.disable)
								.map(({ title }) => title),
						];
					}}
					onAddFn={() =>
						field.pushValue({
							uid: freshUidFn(),
							title: "",
							enable: readConstantConditionUidFn(true, ownerItem) ?? "",
							disable: readConstantConditionUidFn(false, ownerItem) ?? "",
							weight: 1,
						})
					}
					onDuplicateFn={(index) =>
						field.insertValue(index + 1, {
							...structuredClone(values[index]),
							uid: freshUidFn(),
						})
					}
					onRemoveFn={(index) => field.removeValue(index)}
				>
					{(index) => (
						<MoveFields
							value={values[index]}
							validationIssues={readStudioFormValidationIssuesFn(issues, [
								index,
							])}
							onChangeFn={(replacement) =>
								form.setFieldValue(`moves[${index}]`, replacement)
							}
						/>
					)}
				</StudioCollectionSelector>
			)}
		</form.AppField>
	);
};
