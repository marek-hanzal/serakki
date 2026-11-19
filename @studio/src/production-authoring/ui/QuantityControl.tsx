import type { z } from "zod";
import type { QuantitySchema } from "~/item-definition/schema/QuantitySchema";
import type { ReactNode } from "react";
import { StudioNumberControl } from "~studio/studio-control/ui/StudioNumberControl";

interface QuantityControlProps {
	readonly maximumError?: string;
	readonly maximumDescription?: ReactNode;
	readonly maximumLabel?: string;
	readonly minimumError?: string;
	readonly minimumDescription?: ReactNode;
	readonly minimumLabel?: string;
	readonly minimumValue?: number;
	readonly onChangeFn: (quantity: z.infer<typeof QuantitySchema>) => void;
	readonly value: z.infer<typeof QuantitySchema>;
}

/** Renders the reusable minimum and maximum quantity fields without imposing layout. */
const QuantityFields = ({
	maximumError,
	maximumDescription,
	maximumLabel,
	minimumError,
	minimumDescription,
	minimumLabel,
	minimumValue = 1,
	onChangeFn,
	value,
}: QuantityControlProps) => {
	return (
		<>
			<StudioNumberControl
				description={minimumDescription}
				error={minimumError}
				label={minimumLabel ?? "Minimum"}
				value={value.min}
				min={minimumValue}
				onChangeFn={(min) =>
					onChangeFn({
						...value,
						min,
						max: min > value.max ? min : value.max,
					})
				}
			/>
			<StudioNumberControl
				description={maximumDescription}
				error={maximumError}
				label={maximumLabel ?? "Maximum"}
				value={value.max}
				min={minimumValue}
				onChangeFn={(max) =>
					onChangeFn({
						...value,
						min: max < value.min ? max : value.min,
						max,
					})
				}
			/>
		</>
	);
};

/** Edits the required inclusive positive quantity bounds. */
export const QuantityControl = ({
	maximumDescription,
	maximumError,
	minimumDescription,
	minimumError,
	onChangeFn,
	value,
}: QuantityControlProps) => (
	<div className="grid grid-cols-2 gap-3">
		<QuantityFields
			maximumError={maximumError}
			maximumDescription={maximumDescription}
			minimumError={minimumError}
			minimumDescription={minimumDescription}
			value={value}
			onChangeFn={onChangeFn}
		/>
	</div>
);
