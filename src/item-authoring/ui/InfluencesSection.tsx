import { useStore } from "@tanstack/react-form";
import { Effect } from "effect";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { RuntimeIdentityFx } from "~/runtime-identity/context/RuntimeIdentityFx";
import { InfluenceFields } from "~/influence/ui/InfluenceFields";
import { useFormSession } from "~/item-authoring/ui/useFormSession";
import { useFormValidationIssues } from "~/item-authoring/ui/useFormValidationIssues";
import { useFormValidationFocus } from "~/item-authoring/ui/useFormValidationFocus";
import { readStudioFieldErrorFn } from "~/studio-control/fn/readStudioFieldErrorFn";
import { readStudioFormValidationIssuesFn } from "~/studio-control/fn/readStudioFormValidationIssuesFn";
import { StudioCollectionSelector } from "~/studio-control/ui/StudioCollectionSelector";

/** The Item form owns the collection; switching sections keeps the same draft. */
export const InfluencesSection = () => {
	const { form, influenceUid } = useFormSession();
	const values = useStore(form.store, ({ values }) => values.influences);
	const issues = useFormValidationIssues(values);
	const focusRequest = useFormValidationFocus(values);
	const freshUidFn = () =>
		RendererRuntime.runSync(Effect.flatMap(RuntimeIdentityFx, (identityFx) => identityFx));
	return (
		<form.AppField
			name="influences"
			mode="array"
		>
			{(field) => (
				<StudioCollectionSelector
					key={influenceUid}
					dataUi="StudioItemInfluencesCollection"
					label="Influences"
					count={values.length}
					navigationCard
					focusRequest={focusRequest}
					initialSelectedIndex={Math.max(
						0,
						values.findIndex(({ uid }) => uid === influenceUid),
					)}
					error={readStudioFieldErrorFn(field.state.meta.errors)}
					itemLabelFn={(index) => values[index].title || `Influence ${index + 1}`}
					itemSearchTermsFn={(index) => [
						values[index].uid,
					]}
					onAddFn={() =>
						field.pushValue({
							uid: freshUidFn(),
							title: "",
							conditionUid: "",
							modifier: undefined,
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
						<InfluenceFields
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
