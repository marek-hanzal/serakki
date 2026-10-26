import { match } from "ts-pattern";
import { useGameTranslation } from "~/game-language/ui/useGameTranslation";

import type { UnitCostSchema } from "~/production-input/schema/UnitCostSchema";

/** Renders one canonical human-readable unit cost across Studio and Game. */
export const UnitCostValue = ({ unit }: { readonly unit: UnitCostSchema.Type }) => {
	const { translate } = useGameTranslation();
	const label = match({
		from: unit.from,
		singular: unit.cost === 1,
	})
		.with(
			{
				from: "self",
				singular: true,
			},
			() => "unit from this item",
		)
		.with(
			{
				from: "self",
				singular: false,
			},
			() => "units from this item",
		)
		.with(
			{
				from: "target",
				singular: true,
			},
			() => "unit from target",
		)
		.with(
			{
				from: "target",
				singular: false,
			},
			() => "units from target",
		)
		.exhaustive();
	return (
		<>
			{unit.cost} {translate(label)}
		</>
	);
};
