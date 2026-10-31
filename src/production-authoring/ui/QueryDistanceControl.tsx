import type { QuerySchema } from "~/item-query/schema/QuerySchema";
import type { ConditionQuerySchema } from "~/item-query/schema/ConditionQuerySchema";
import { StudioSelect } from "~/studio-control/ui/StudioSelect";
import { StudioValueField } from "~/studio-control/ui/StudioValueField";
import { BoardDistancePresentation } from "~/item-query/ui/BoardDistancePresentation";
import { ConditionDistancePresentation } from "~/item-query/ui/ConditionDistancePresentation";

const boardDistanceOptions = [
	{
		...BoardDistancePresentation.any,
		value: "any",
	},
	{
		...BoardDistancePresentation.self,
		value: "self",
	},
	{
		...BoardDistancePresentation.close,
		value: "close",
	},
	{
		...BoardDistancePresentation["near-close"],
		value: "near-close",
	},
	{
		...BoardDistancePresentation.near,
		value: "near",
	},
	{
		...BoardDistancePresentation.far,
		value: "far",
	},
] as const;

type Props = {
	readonly error?: string;
} & (
	| {
			readonly allowSpaces?: false;
			readonly onChangeFn: (query: QuerySchema.Type) => void;
			readonly value: QuerySchema.Type;
	  }
	| {
			readonly allowSpaces: true;
			readonly onChangeFn: (query: ConditionQuerySchema.Type) => void;
			readonly value: ConditionQuerySchema.Type;
	  }
);

/** Only rule authoring can select Spaces; input controls retain the Board query contract. */
export const QueryDistanceControl = (props: Props) => {
	const options = props.allowSpaces
		? [
				...boardDistanceOptions,
				{
					...ConditionDistancePresentation.spaces,
					value: "spaces",
				} as const,
			]
		: boardDistanceOptions;
	return (
		<StudioValueField
			as="div"
			dataUi="QueryDistanceControl"
			description={ConditionDistancePresentation[props.value.distance].description}
			error={props.error}
			label="Search area"
			required
		>
			<StudioSelect
				label="Search area"
				invalid={props.error !== undefined}
				size="control"
				value={props.value.distance}
				options={options}
				onChangeFn={(distance) => {
					if (props.allowSpaces) {
						props.onChangeFn({
							...props.value,
							distance,
						});
					} else if (distance !== "spaces") {
						props.onChangeFn({
							...props.value,
							distance,
						});
					}
				}}
			/>
		</StudioValueField>
	);
};
