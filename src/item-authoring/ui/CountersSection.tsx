import { useStore } from "@tanstack/react-form";
import { Effect } from "effect";
import { Gauge } from "lucide-react";
import { Status } from "~/ui/ui/Status";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { RuntimeIdentityFx } from "~/runtime-identity/context/RuntimeIdentityFx";
import { CounterFields } from "~/counter/ui/CounterFields";
import { useFormSession } from "~/item-authoring/ui/useFormSession";
import { useFormValidationIssues } from "~/item-authoring/ui/useFormValidationIssues";
import { useFormValidationFocus } from "~/item-authoring/ui/useFormValidationFocus";
import { readStudioFieldErrorFn } from "~/studio-control/fn/readStudioFieldErrorFn";
import { readStudioFormValidationIssuesFn } from "~/studio-control/fn/readStudioFormValidationIssuesFn";
import { StudioCollectionSelector } from "~/studio-control/ui/StudioCollectionSelector";

/** The Item form owns the collection and keeps incomplete definitions until Save. */
export const CountersSection = () => {
	const { form, counterUid } = useFormSession();
	const values = useStore(form.store, ({ values }) => values.counters);
	const issues = useFormValidationIssues(values);
	const focusRequest = useFormValidationFocus(values);
	const freshUidFn = () =>
		RendererRuntime.runSync(Effect.flatMap(RuntimeIdentityFx, (identityFx) => identityFx));
	return (
		<form.AppField
			name="counters"
			mode="array"
		>
			{(field) => (
				<>
					<StudioCollectionSelector
						key={counterUid}
						dataUi="StudioItemCountersCollection"
						label="Counters"
						count={values.length}
						navigationCard
						initialSelectedIndex={Math.max(
							0,
							values.findIndex(({ uid }) => uid === counterUid),
						)}
						focusRequest={focusRequest}
						error={readStudioFieldErrorFn(field.state.meta.errors)}
						itemLabelFn={(index) =>
							values[index].title || values[index].name || `Counter ${index + 1}`
						}
						itemSearchTermsFn={(index) => [
							values[index].uid,
							values[index].name,
							values[index].title,
						]}
						onAddFn={() =>
							field.pushValue({
								uid: freshUidFn(),
								name: "",
								title: "",
								initial: Number.NaN,
							})
						}
						onDuplicateFn={(index) =>
							field.insertValue(index + 1, {
								...structuredClone(values[index]),
								uid: freshUidFn(),
								name: "",
							})
						}
						onRemoveFn={(index) => field.removeValue(index)}
					>
						{(index) => (
							<CounterFields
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
					{values.length === 0 ? (
						<Status
							icon={Gauge}
							size="large"
							variant="flat"
							title="Add a Counter"
						/>
					) : null}
				</>
			)}
		</form.AppField>
	);
};
