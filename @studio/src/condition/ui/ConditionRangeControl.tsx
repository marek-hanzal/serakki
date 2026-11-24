import type { z } from "zod";
import { RangeSchema } from "~/production-condition/schema/RangeSchema";
import { StudioNumberControl } from "~studio/studio-control/ui/StudioNumberControl";

/** Clears either count bound independently; canonical form admission rejects an empty range. */
export const ConditionRangeControl = ({
	value,
	onChangeFn,
	minimumError,
	maximumError,
}: {
	readonly value: z.infer<typeof RangeSchema>;
	readonly onChangeFn: (value: z.infer<typeof RangeSchema>) => void;
	readonly minimumError?: string;
	readonly maximumError?: string;
}) => {
	return (
		<div className="grid grid-cols-2 gap-3">
			<StudioNumberControl
				label="Minimum count"
				required={false}
				field={RangeSchema.shape.min}
				value={value.min ?? Number.NaN}
				clearLabel="Clear"
				error={minimumError}
				onChangeFn={(min) => {
					if (Number.isNaN(min)) {
						const { min: _min, ...next } = value;
						onChangeFn(next);
						return;
					}
					onChangeFn({
						...value,
						min,
						max: value.max !== undefined && min > value.max ? min : value.max,
					});
				}}
			/>
			<StudioNumberControl
				label="Maximum count"
				required={false}
				field={RangeSchema.shape.max}
				value={value.max ?? Number.NaN}
				clearLabel="Clear"
				error={maximumError}
				onChangeFn={(max) => {
					if (Number.isNaN(max)) {
						const { max: _max, ...next } = value;
						onChangeFn(next);
						return;
					}
					onChangeFn({
						...value,
						min: value.min !== undefined && max < value.min ? max : value.min,
						max,
					});
				}}
			/>
		</div>
	);
};
