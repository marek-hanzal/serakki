import type { RangeSchema } from "~/production-condition/schema/RangeSchema";
import { EditorNumberControl } from "~/editor-control/ui/EditorNumberControl";
import { useTranslator } from "~/translation/ui/useTranslator";

/** Clears either count bound independently; canonical form admission rejects an empty range. */
export const ConditionRangeControl = ({
	value,
	onChangeFn,
	minimumError,
	maximumError,
}: {
	readonly value: RangeSchema.Type;
	readonly onChangeFn: (value: RangeSchema.Type) => void;
	readonly minimumError?: string;
	readonly maximumError?: string;
}) => {
	const translator = useTranslator();
	return (
		<div className="grid grid-cols-2 gap-3">
			<EditorNumberControl
				label={translator.textFn("Minimum count")}
				required={false}
				min={0}
				value={value.min ?? Number.NaN}
				clearLabel={translator.textFn("Clear")}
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
			<EditorNumberControl
				label={translator.textFn("Maximum count")}
				required={false}
				min={0}
				value={value.max ?? Number.NaN}
				clearLabel={translator.textFn("Clear")}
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
