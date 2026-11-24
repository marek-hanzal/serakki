import type { z } from "zod";
import { CounterOutcomeSchema } from "~/outcome/schema/CounterOutcomeSchema";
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
				field={CounterOutcomeSchema.shape.counterUid}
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
				field={CounterOutcomeSchema.shape.delta}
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
