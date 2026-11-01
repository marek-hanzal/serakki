import { useStore } from "@tanstack/react-form";
import { CounterTargetControl } from "~/counter/ui/CounterTargetControl";
import type { CounterInputSchema } from "~/production-input/schema/CounterInputSchema";
import { useFormSession } from "~/item-authoring/ui/useFormSession";
import { readStudioFormValidationErrorFn } from "~/studio-control/fn/readStudioFormValidationErrorFn";
import type { StudioFormValidationIssue } from "~/studio-control/type/StudioFormValidationIssue";
import { StudioNumberControl } from "~/studio-control/ui/StudioNumberControl";
import { SectionEnd } from "~/ui/ui/SectionEnd";
import { Markdown } from "~/ui/ui/Markdown";

/** A fixed payment is authored here; actual payer selection belongs to Production start. */
export const CounterInputControl = ({
	input,
	issues = [],
	onChangeFn,
}: {
	readonly input: CounterInputSchema.Type;
	readonly issues?: readonly StudioFormValidationIssue[];
	readonly onChangeFn: (input: CounterInputSchema.Type) => void;
}) => {
	const { form } = useFormSession();
	const ownerItem = useStore(form.store, ({ values }) => values);
	return (
		<article
			className="grid gap-4"
			data-ui="CounterInputControl"
		>
			<CounterTargetControl
				ownerItem={ownerItem}
				target={input.target}
				counterUid={input.counterUid}
				validationIssues={issues}
				description={
					<Markdown>
						{
							"**This Item** pays from the instance starting Production. **Selected Items** finds one eligible payer in the search area. One Item must cover the whole cost; several smaller balances are never combined."
						}
					</Markdown>
				}
				onChangeFn={(selected) =>
					onChangeFn({
						...input,
						...selected,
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
							"The exact amount paid **once, when the Job starts**. For example, a cost of **2.5 Energy** requires one payer that can lose 2.5 without going below its current minimum.\n\nAdding a request to the queue checks affordability but takes nothing and reserves nothing. Start checks again. Cancelling a started Job does not refund the payment. Later balance changes do not stop paid work."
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
			<SectionEnd />
		</article>
	);
};
