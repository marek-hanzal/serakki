import type { z } from "zod";
import type { QuantitySchema } from "~/item-definition/schema/QuantitySchema";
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
			value={value.min}
			min={1}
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
			value={value.max}
			min={1}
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
