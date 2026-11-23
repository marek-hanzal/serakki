import type { z } from "zod";
import type { CounterOutcomeSchema } from "~/outcome/schema/CounterOutcomeSchema";
import { CounterPicker } from "~studio/counter/ui/CounterPicker";
import { useFormValidation } from "~studio/item-authoring/ui/useFormValidation";
import { readStudioFormValidationErrorFn } from "~studio/studio-control/fn/readStudioFormValidationErrorFn";
import { StudioNumberControl } from "~studio/studio-control/ui/StudioNumberControl";

export const CounterOutcomeFields = ({
	path,
	onChangeFn,
	value,
}: {
	readonly path: ReadonlyArray<PropertyKey>;
	readonly value: z.infer<typeof CounterOutcomeSchema>;
	readonly onChangeFn: (value: z.infer<typeof CounterOutcomeSchema>) => void;
}) => {
	const { issues: validationIssues } = useFormValidation(path);
	return (
		<>
			<CounterPicker
				value={value.counterUid}
				error={readStudioFormValidationErrorFn(validationIssues, "counterUid")}
				description="Change the Counter on this action's Self. In Apply/Receive, Self is the participant running this branch."
				onChangeFn={(counterUid) =>
					onChangeFn({
						...value,
						counterUid,
					})
				}
			/>
			<StudioNumberControl
				label="Change"
				value={value.delta}
				clearLabel="Clear"
				min={-1_000_000}
				max={1_000_000}
				description="A positive whole amount adds to the Counter, a negative amount subtracts, and zero leaves it unchanged. A present Counter is clipped to its own current bounds. A missing Counter does nothing."
				error={readStudioFormValidationErrorFn(validationIssues, "delta")}
				onChangeFn={(delta) =>
					onChangeFn({
						...value,
						delta,
					})
				}
			/>
		</>
	);
};
