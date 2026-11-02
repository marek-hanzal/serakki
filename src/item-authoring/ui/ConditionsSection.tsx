import { useStore } from "@tanstack/react-form";
import { Effect } from "effect";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { RuntimeIdentityFx } from "~/runtime-identity/context/RuntimeIdentityFx";
import { ConditionFields } from "~/condition/ui/ConditionFields";
import { useFormSession } from "~/item-authoring/ui/useFormSession";
import { useFormValidationIssues } from "~/item-authoring/ui/useFormValidationIssues";
import { useFormValidationFocus } from "~/item-authoring/ui/useFormValidationFocus";
import { readStudioFieldErrorFn } from "~/studio-control/fn/readStudioFieldErrorFn";
import { readStudioFormValidationIssuesFn } from "~/studio-control/fn/readStudioFormValidationIssuesFn";
import { StudioCollectionSelector } from "~/studio-control/ui/StudioCollectionSelector";

/** The Item form owns the collection; switching sections keeps the same draft. */
export const ConditionsSection = () => {
	const { form, conditionUid, ruleSetUid } = useFormSession();
	const ownerItem = useStore(form.store, ({ values }) => values);
	const values = ownerItem.conditions;
	const issues = useFormValidationIssues(values);
	const focusRequest = useFormValidationFocus(values);
	const freshUidFn = () =>
		RendererRuntime.runSync(Effect.flatMap(RuntimeIdentityFx, (identityFx) => identityFx));
	return (
		<form.AppField
			name="conditions"
			mode="array"
		>
			{(field) => (
				<StudioCollectionSelector
					key={conditionUid}
					dataUi="StudioItemConditionsCollection"
					label="Conditions"
					count={values.length}
					navigationCard
					focusRequest={focusRequest}
					initialSelectedIndex={Math.max(
						0,
						values.findIndex(({ uid }) => uid === conditionUid),
					)}
					error={readStudioFieldErrorFn(field.state.meta.errors)}
					itemLabelFn={(index) => values[index].title || `Condition ${index + 1}`}
					itemSearchTermsFn={(index) => [
						values[index].uid,
					]}
					onAddFn={() =>
						field.pushValue({
							uid: freshUidFn(),
							title: "",
							ruleSets: [],
						})
					}
					onDuplicateFn={(index) =>
						field.insertValue(index + 1, {
							...structuredClone(values[index]),
							uid: freshUidFn(),
							ruleSets: values[index].ruleSets.map((group) => ({
								...structuredClone(group),
								uid: freshUidFn(),
							})),
						})
					}
					onMoveFn={(from, to) => field.moveValue(from, to)}
					onRemoveFn={(index) => field.removeValue(index)}
				>
					{(index) => (
						<ConditionFields
							ownerItem={ownerItem}
							ruleSetUid={ruleSetUid}
							value={values[index]}
							validationIssues={readStudioFormValidationIssuesFn(issues, [
								index,
							])}
							onChangeFn={(replacement) =>
								field.handleChange((current) =>
									current.map((value, currentIndex) =>
										currentIndex === index ? replacement : value,
									),
								)
							}
						/>
					)}
				</StudioCollectionSelector>
			)}
		</form.AppField>
	);
};
