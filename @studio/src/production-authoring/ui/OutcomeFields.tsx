import type { z } from "zod";
import { match } from "ts-pattern";
import { OutcomeAvailableSchema } from "~/outcome/schema/OutcomeAvailableSchema";
import { TimeOutcomeSchema } from "~/outcome/schema/TimeOutcomeSchema";
import { readFieldMetaFn } from "~studio/studio-control/fn/readFieldMetaFn";
import { CounterTransferOutcomeSchema } from "~/outcome/schema/CounterTransferOutcomeSchema";
import type { OutcomeSchema } from "~/outcome/schema/OutcomeSchema";
import { ConditionControl } from "~studio/condition/ui/ConditionControl";
import { CounterPicker } from "~studio/counter/ui/CounterPicker";
import { useFormValidation } from "~studio/item-authoring/ui/useFormValidation";
import { AtmosphereOutcomeFields } from "~studio/production-authoring/ui/AtmosphereOutcomeFields";
import { CounterOutcomeFields } from "~studio/production-authoring/ui/CounterOutcomeFields";
import { ItemOutcomeFields } from "~studio/production-authoring/ui/ItemOutcomeFields";
import { MoveOutcomeFields } from "~studio/production-authoring/ui/MoveOutcomeFields";
import { OrderOutcomeFields } from "~studio/production-authoring/ui/OrderOutcomeFields";
import { PlaylistOutcomeFields } from "~studio/production-authoring/ui/PlaylistOutcomeFields";
import { ReplaceOutcomeFields } from "~studio/production-authoring/ui/ReplaceOutcomeFields";
import { SpaceOutcomeFields } from "~studio/production-authoring/ui/SpaceOutcomeFields";
import { SpaceResetOutcomeFields } from "~studio/production-authoring/ui/SpaceResetOutcomeFields";
import { readStudioFormValidationErrorFn } from "~studio/studio-control/fn/readStudioFormValidationErrorFn";
import { StudioTimeInput } from "~studio/studio-control/ui/StudioTimeInput";
import { StudioValueField } from "~studio/studio-control/ui/StudioValueField";

/** Controlled Outcome fields remain independent of collection selection and panel placement. */
export const OutcomeFields = ({
	path,
	onChangeFn,
	value,
}: {
	readonly path: ReadonlyArray<PropertyKey>;
	readonly onChangeFn: (outcome: z.infer<typeof OutcomeSchema>) => void;
	readonly value: z.infer<typeof OutcomeSchema>;
}) => {
	const { issues: validationIssues } = useFormValidation(path);
	const changeOperationFn = (outcome: z.infer<typeof OutcomeSchema>) =>
		onChangeFn({
			...outcome,
			available: value.available,
		});
	return (
		<div
			className="grid gap-3"
			data-ui="StudioOutcomeFields"
		>
			<ConditionControl
				label="Available"
				optional
				value={value.available}
				error={readStudioFormValidationErrorFn(validationIssues, "available")}
				field={OutcomeAvailableSchema}
				onChangeFn={(available) =>
					onChangeFn({
						...value,
						available,
					})
				}
			/>
			{match(value)
				.with(
					{
						type: "order",
					},
					(outcome) => (
						<OrderOutcomeFields
							path={path}
							value={outcome}
							onChangeFn={changeOperationFn}
						/>
					),
				)
				.with(
					{
						type: "atmosphere",
					},
					(outcome) => (
						<AtmosphereOutcomeFields
							path={path}
							value={outcome}
							onChangeFn={changeOperationFn}
						/>
					),
				)
				.with(
					{
						type: "time",
					},
					(outcome) => {
						const error = readStudioFormValidationErrorFn(validationIssues, "time");
						return (
							<StudioValueField
								label="World time"
								required
								error={
									error === undefined ? undefined : "Enter a valid time of day."
								}
								// The schema owns the meaning; the clock input adds its format hint.
								description={
									<>
										{
											readFieldMetaFn(TimeOutcomeSchema.shape.timeOfDayMs)
												.description
										}{" "}
										Enter 6 for 06:00, or 06:30.
									</>
								}
							>
								<StudioTimeInput
									time={outcome.timeOfDayMs}
									name="outcome-time"
									title="World time"
									clearLabel="Clear"
									invalid={error !== undefined}
									onChangeFn={(timeOfDayMs) =>
										changeOperationFn({
											...outcome,
											timeOfDayMs,
										})
									}
								/>
							</StudioValueField>
						);
					},
				)
				.with(
					{
						type: "counter",
					},
					(outcome) => (
						<CounterOutcomeFields
							path={path}
							value={outcome}
							onChangeFn={changeOperationFn}
						/>
					),
				)
				.with(
					{
						type: "counter-transfer",
					},
					(outcome) => (
						<CounterPicker
							value={outcome.counterUid}
							field={CounterTransferOutcomeSchema.shape.counterUid}
							error={readStudioFormValidationErrorFn(validationIssues, "counterUid")}
							onChangeFn={(counterUid) =>
								changeOperationFn({
									...outcome,
									counterUid,
								})
							}
						/>
					),
				)

				.with(
					{
						type: "replace",
					},
					(outcome) => (
						<ReplaceOutcomeFields
							path={path}
							value={outcome}
							onChangeFn={changeOperationFn}
						/>
					),
				)
				.with(
					{
						type: "remove",
					},
					() => null,
				)
				.with(
					{
						type: "playlist",
					},
					(outcome) => (
						<PlaylistOutcomeFields
							path={path}
							value={outcome}
							onChangeFn={changeOperationFn}
						/>
					),
				)
				.with(
					{
						type: "move",
					},
					(outcome) => (
						<MoveOutcomeFields
							path={path}
							value={outcome}
							onChangeFn={changeOperationFn}
						/>
					),
				)
				.with(
					{
						type: "item",
					},
					(outcome) => (
						<ItemOutcomeFields
							path={path}
							value={outcome}
							onChangeFn={changeOperationFn}
						/>
					),
				)
				.with(
					{
						type: "space",
					},
					(outcome) => (
						<SpaceOutcomeFields
							path={path}
							value={outcome}
							onChangeFn={changeOperationFn}
						/>
					),
				)
				.with(
					{
						type: "space-reset",
					},
					(outcome) => (
						<SpaceResetOutcomeFields
							path={path}
							value={outcome}
							onChangeFn={changeOperationFn}
						/>
					),
				)
				.exhaustive()}
		</div>
	);
};
