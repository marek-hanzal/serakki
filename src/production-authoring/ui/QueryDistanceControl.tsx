import { Markdown } from "~/ui/ui/Markdown";
import { LocateFixed, Focus, Scan, Radar, Telescope, Globe, Orbit } from "lucide-react";
import type { QuerySchema } from "~/item-query/schema/QuerySchema";
import type { ConditionQuerySchema } from "~/item-query/schema/ConditionQuerySchema";
import { StudioChoiceControl } from "~/studio-control/ui/StudioChoiceControl";
import { BoardDistancePresentation } from "~/item-query/ui/BoardDistancePresentation";
import { ConditionDistancePresentation } from "~/item-query/ui/ConditionDistancePresentation";

const boardDistanceOptions = [
	{
		...BoardDistancePresentation.any,
		value: "any",
		icon: <Globe className="size-4 shrink-0" />,
	},
	{
		...BoardDistancePresentation.self,
		value: "self",
		icon: <LocateFixed className="size-4 shrink-0" />,
	},
	{
		...BoardDistancePresentation.close,
		value: "close",
		icon: <Focus className="size-4 shrink-0" />,
	},
	{
		...BoardDistancePresentation["near-close"],
		value: "near-close",
		icon: <Scan className="size-4 shrink-0" />,
	},
	{
		...BoardDistancePresentation.near,
		value: "near",
		icon: <Radar className="size-4 shrink-0" />,
	},
	{
		...BoardDistancePresentation.far,
		value: "far",
		icon: <Telescope className="size-4 shrink-0" />,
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
				{
					...ConditionDistancePresentation.spaces,
					value: "spaces",
					icon: <Orbit className="size-4 shrink-0" />,
				} as const,
				...boardDistanceOptions,
			]
		: boardDistanceOptions;
	return (
		<StudioChoiceControl
			error={props.error}
			label="Search area"
			value={props.value.distance}
			options={options.map((option) => ({
				...option,
				description: <Markdown>{option.description}</Markdown>,
			}))}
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
	);
};
