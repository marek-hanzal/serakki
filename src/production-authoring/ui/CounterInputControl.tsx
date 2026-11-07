import { SelfCounterPicker } from "~/counter/ui/SelfCounterPicker";
import type { CounterInputSchema } from "~/production-input/schema/CounterInputSchema";
import { readStudioFormValidationErrorFn } from "~/studio-control/fn/readStudioFormValidationErrorFn";
import type { StudioFormValidationIssue } from "~/studio-control/type/StudioFormValidationIssue";
import { StudioNumberControl } from "~/studio-control/ui/StudioNumberControl";
import { Markdown } from "~/ui/ui/Markdown";

/** A fixed payment is made from the exact Production owner at Job start. */
export const CounterInputControl = ({
	input,
	issues = [],
	onChangeFn,
}: {
	readonly input: CounterInputSchema.Type;
	readonly issues?: readonly StudioFormValidationIssue[];
	readonly onChangeFn: (input: CounterInputSchema.Type) => void;
}) => {
	return (
		<article
			className="grid gap-4"
			data-ui="CounterInputControl"
		>
			<SelfCounterPicker
				value={input.counterUid}
				error={readStudioFormValidationErrorFn(issues, "counterUid")}
				description="Pay from the exact Item starting this Production."
				onChangeFn={(counterUid) =>
					onChangeFn({
						...input,
						counterUid,
					})
				}
			/>
			<StudioNumberControl
				label="Cost"
				value={input.cost}
				min={0.01}
				max={1_000_000}
				step={0.01}
				clearLabel="Clear"
				error={readStudioFormValidationErrorFn(issues, "cost")}
				description={
					<Markdown>
						{
							"The exact amount paid **once, when the Line starts**. For example, a cost of **2.5 Energy** requires this Item to lose 2.5 without going below its current minimum.\n\nProduction checks and pays the complete cost atomically when the Job starts. A refused start takes nothing and retains no request. Cancelling started work does not refund its payment, and later balance changes do not stop paid work."
						}
					</Markdown>
				}
				onChangeFn={(cost) =>
					onChangeFn({
						...input,
						cost,
					})
				}
			/>
		</article>
	);
};
