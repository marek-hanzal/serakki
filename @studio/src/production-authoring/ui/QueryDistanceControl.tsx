import type { z } from "zod";
import type { DistanceSchema } from "~/item-location/schema/DistanceSchema";
import type { ConditionQuerySchema } from "~/item-query/schema/ConditionQuerySchema";
import { StudioSelect } from "~studio/studio-control/ui/StudioSelect";
import { StudioValueField } from "~studio/studio-control/ui/StudioValueField";
import { BoardDistancePresentation } from "~/item-query/ui/BoardDistancePresentation";
import { ConditionDistancePresentation } from "~studio/item-query/ui/ConditionDistancePresentation";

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
			readonly onChangeFn: (distance: DistanceSchema.Type) => void;
			readonly value: DistanceSchema.Type;
	  }
	| {
			readonly allowSpaces: true;
			readonly onChangeFn: (
				distance: z.infer<typeof ConditionQuerySchema>["distance"],
			) => void;
			readonly value: z.infer<typeof ConditionQuerySchema>["distance"];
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
			description={ConditionDistancePresentation[props.value].description}
			error={props.error}
			label="Search area"
			required
		>
			<StudioSelect
				label="Search area"
				invalid={props.error !== undefined}
				size="control"
				value={props.value}
				options={options}
				onChangeFn={(distance) => {
					if (props.allowSpaces) props.onChangeFn(distance);
					else if (distance !== "spaces") props.onChangeFn(distance);
				}}
			/>
		</StudioValueField>
	);
};
