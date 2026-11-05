import { useStore } from "@tanstack/react-form";
import { Effect } from "effect";
import { Radar } from "lucide-react";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { RuntimeIdentityFx } from "~/runtime-identity/context/RuntimeIdentityFx";
import { ReactionFields } from "~/reaction/ui/ReactionFields";
import { useFormSession } from "~/item-authoring/ui/useFormSession";
import { useFormValidationIssues } from "~/item-authoring/ui/useFormValidationIssues";
import { useFormValidationFocus } from "~/item-authoring/ui/useFormValidationFocus";
import { readStudioFieldErrorFn } from "~/studio-control/fn/readStudioFieldErrorFn";
import { readStudioFormValidationIssuesFn } from "~/studio-control/fn/readStudioFormValidationIssuesFn";
import { StudioCollectionSelector } from "~/studio-control/ui/StudioCollectionSelector";
import { Status } from "~/ui/ui/Status";

/** Reactions share the Item draft and its submitted validation feedback. */
export const ReactionsSection = () => {
	const { form, reactionUid } = useFormSession();
	const ownerItem = useStore(form.store, ({ values }) => values);
	const values = ownerItem.reactions;
	const issues = useFormValidationIssues(values);
	const focusRequest = useFormValidationFocus(values);
	const freshUidFn = () =>
		RendererRuntime.runSync(Effect.flatMap(RuntimeIdentityFx, (identityFx) => identityFx));
	return (
		<form.AppField
			name="reactions"
			mode="array"
		>
			{(field) => (
				<>
					<StudioCollectionSelector
						key={reactionUid}
						dataUi="StudioItemReactionsCollection"
						label="Reactions"
						count={values.length}
						navigationCard
						initialSelectedIndex={Math.max(
							0,
							values.findIndex(({ uid }) => uid === reactionUid),
						)}
						focusRequest={focusRequest}
						error={readStudioFieldErrorFn(field.state.meta.errors)}
						itemLabelFn={(index) => values[index].title || `Reaction ${index + 1}`}
						itemSearchTermsFn={(index) => {
							const reaction = values[index];
							return [
								reaction.uid,
								reaction.title,
								reaction.conditionUid,
								ownerItem.conditions.find(
									({ uid }) => uid === reaction.conditionUid,
								)?.title ?? "",
								...reaction.lines.flatMap(({ line }) => [
									line.uid,
									line.title,
								]),
							];
						}}
						onAddFn={() =>
							field.pushValue({
								uid: freshUidFn(),
								title: "",
								conditionUid: "",
								lines: [],
							})
						}
						onDuplicateFn={(index) =>
							field.insertValue(index + 1, {
								...values[index],
								uid: freshUidFn(),
								lines: values[index].lines.map((candidate) => ({
									...candidate,
									line: {
										...structuredClone(candidate.line),
										uid: freshUidFn(),
									},
								})),
							})
						}
						onMoveFn={(from, to) => field.moveValue(from, to)}
						onRemoveFn={(index) => field.removeValue(index)}
					>
						{(index) => (
							<ReactionFields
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
							icon={Radar}
							size="large"
							variant="flat"
							title="Add a Reaction"
						/>
					) : null}
				</>
			)}
		</form.AppField>
	);
};
