import { useRef } from "react";
import { useStudioUidCreation } from "~studio/authoring-session/ui/useStudioUidCreation";
import { Clock } from "lucide-react";
import { ConditionControl } from "~studio/condition/ui/ConditionControl";
import { useFormValidationFocus } from "~studio/item-authoring/ui/useFormValidationFocus";
import { useFormValidationIssues } from "~studio/item-authoring/ui/useFormValidationIssues";
import { editStudioCollectionFn } from "~studio/studio-control/fn/editStudioCollectionFn";
import { readStudioFormValidationErrorFn } from "~studio/studio-control/fn/readStudioFormValidationErrorFn";
import { StudioCollectionSelector } from "~studio/studio-control/ui/StudioCollectionSelector";
import { StudioDurationControl } from "~studio/studio-control/ui/StudioDurationControl";
import { formatDurationFn } from "~/primitive/fn/formatDurationFn";
import { createIntervalFn } from "~studio/production-authoring/fn/createIntervalFn";
import type { ProductionDraft } from "~studio/production-authoring/type/ProductionDraft";
import { LineAuthoringContext } from "~studio/production-authoring/ui/LineAuthoringContext";
import { OutcomeControl } from "~studio/production-authoring/ui/OutcomeControl";
import { useLineAuthoring } from "~studio/production-authoring/ui/useLineAuthoring";

/**
 * The Item edits ordered intervals; each copied entry owns a fresh timer UID. A pulse directly
 * evaluates its gate and Outcomes on the Item itself, so only the selected Interval keeps the
 * form selection.
 */
export const IntervalCollectionControl = ({
	value,
	error,
	onChangeFn,
}: {
	readonly value?: readonly ProductionDraft.Interval[];
	readonly error?: string;
	readonly onChangeFn: (value: ProductionDraft.Interval[]) => void;
}) => {
	const creation = useStudioUidCreation();
	const currentValue = useRef(value);
	currentValue.current = value;
	const { selection } = useLineAuthoring();
	const timers = value ?? [];
	const issues = useFormValidationIssues(value);
	const focusRequest = useFormValidationFocus(value);
	const selectedIndex = timers.findIndex(({ uid }) => uid === selection.intervalUid);

	const onEditFn = (edit: editStudioCollectionFn.Edit<ProductionDraft.Interval>) =>
		onChangeFn(editStudioCollectionFn(timers, edit));
	return (
		<StudioCollectionSelector
			key={selection.intervalUid}
			dataUi="StudioIntervalsCollection"
			label="Intervals"
			panel={{
				root: true,
				title: "Intervals",
				entryTitle: "Interval",
				entryTitleFn: (index) => `Every ${formatDurationFn(timers[index].intervalMs)}`,
				createLabel: "Create interval",
				icon: Clock,
				initialOpen: selectedIndex >= 0,
			}}
			addChoiceTitle="Create interval"
			count={timers.length}
			initialSelectedIndex={Math.max(0, selectedIndex)}
			error={creation.error ?? error}
			focusRequest={focusRequest}
			itemKeyFn={(index) => timers[index].uid}
			itemLabelFn={(index) => `Every ${formatDurationFn(timers[index].intervalMs)}`}
			itemSearchTermsFn={(index) => [
				timers[index].uid,
			]}
			onAddFn={() =>
				creation.createFn((uid) => {
					if (currentValue.current !== value) return false;
					onEditFn({
						type: "append",
						value: createIntervalFn(uid),
					});
				})
			}
			onDuplicateFn={(index) =>
				creation.createFn((uid) => {
					if (currentValue.current !== value) return false;
					onEditFn({
						type: "duplicate",
						index,
						copyFn: (timer) => ({
							...structuredClone(timer),
							uid,
						}),
					});
				})
			}
			onMoveFn={(from, to) =>
				onEditFn({
					type: "move",
					from,
					to,
				})
			}
			onRemoveFn={(index) =>
				onEditFn({
					type: "remove",
					index,
				})
			}
		>
			{(index) => {
				const timer = timers[index];
				const timerSelection = selection.intervalUid === timer.uid ? selection : {};
				const updateFn = (value: ProductionDraft.Interval) =>
					onEditFn({
						type: "replace",
						index,
						value,
					});
				return (
					<div
						className="grid min-w-0 gap-4"
						data-ui="IntervalFields"
					>
						<StudioDurationControl
							label="Period (mm:ss)"
							min={100}
							step={100}
							value={timer.intervalMs}
							description="Attempt the action every period. A blocked attempt waits for the next pulse. Replace the Item to change its phase."
							error={readStudioFormValidationErrorFn(issues, index, "intervalMs")}
							onChangeFn={(intervalMs) =>
								updateFn({
									...timer,
									intervalMs,
								})
							}
						/>
						<LineAuthoringContext
							value={{
								ownerIsSelf: true,
								selection: timerSelection,
							}}
						>
							<ConditionControl
								label="Available"
								optional
								value={timer.available}
								description="Attempt the Outcomes when this Condition passes; otherwise wait for the next period."
								onChangeFn={(available) =>
									updateFn({
										...timer,
										available,
									})
								}
							/>
							<OutcomeControl
								optional
								value={timer.type === undefined ? undefined : timer}
								initialOpen={timerSelection.outcomeIndex !== undefined}
								onChangeFn={(plan) =>
									updateFn({
										...plan,
										uid: timer.uid,
										intervalMs: timer.intervalMs,
										available: timer.available,
									})
								}
							/>
						</LineAuthoringContext>
					</div>
				);
			}}
		</StudioCollectionSelector>
	);
};
