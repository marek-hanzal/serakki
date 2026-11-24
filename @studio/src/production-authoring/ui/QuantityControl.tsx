import type { z } from "zod";
import { QuantitySchema } from "~/item-definition/schema/QuantitySchema";
import { StudioNumberControl } from "~studio/studio-control/ui/StudioNumberControl";

/** Edits the required inclusive positive quantity bounds; each bound drags the other along. */
export const QuantityControl = ({
	maximumError,
	minimumError,
	onChangeFn,
	value,
}: {
	readonly maximumError?: string;
	readonly minimumError?: string;
	readonly onChangeFn: (quantity: z.infer<typeof QuantitySchema>) => void;
	readonly value: z.infer<typeof QuantitySchema>;
}) => (
	<div className="grid grid-cols-2 gap-3">
		<StudioNumberControl
			error={minimumError}
			label="Minimum"
			field={QuantitySchema.shape.min}
			value={value.min}
			onChangeFn={(min) =>
				onChangeFn({
					...value,
					min,
					max: min > value.max ? min : value.max,
				})
			}
		/>
		<StudioNumberControl
			error={maximumError}
			label="Maximum"
			field={QuantitySchema.shape.max}
			value={value.max}
			onChangeFn={(max) =>
				onChangeFn({
					...value,
					min: max < value.min ? max : value.min,
					max,
				})
			}
		/>
	</div>
);
