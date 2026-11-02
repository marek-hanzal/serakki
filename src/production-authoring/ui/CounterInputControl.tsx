import { CounterTargetControl } from "~/counter/ui/CounterTargetControl";
import type { CounterInputSchema } from "~/production-input/schema/CounterInputSchema";
import { useLineAuthoring } from "~/production-authoring/ui/useLineAuthoring";
import { readStudioFormValidationErrorFn } from "~/studio-control/fn/readStudioFormValidationErrorFn";
import type { StudioFormValidationIssue } from "~/studio-control/type/StudioFormValidationIssue";
import { StudioNumberControl } from "~/studio-control/ui/StudioNumberControl";
import { SectionEnd } from "~/ui/ui/SectionEnd";
import { Markdown } from "~/ui/ui/Markdown";

/** A fixed payment is authored here; actual payer selection belongs to Production start. */
export const CounterInputControl = ({
	input,
	issues = [],
	selfItemUid,
	onSelfItemUidChangeFn,
	onChangeFn,
}: {
	readonly input: CounterInputSchema.Type;
	readonly issues?: readonly StudioFormValidationIssue[];
	readonly selfItemUid: string | null;
	readonly onSelfItemUidChangeFn: (itemUid: string) => void;
	readonly onChangeFn: (input: CounterInputSchema.Type) => void;
}) => {
	const { selfItem: ownerItem } = useLineAuthoring();
	return (
		<article
			className="grid gap-4"
			data-ui="CounterInputControl"
		>
			<CounterTargetControl
				ownerItem={ownerItem}
				selfItemUid={selfItemUid}
				onSelfItemUidChangeFn={onSelfItemUidChangeFn}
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
							"The exact amount paid **once, when the Line starts**. For example, a cost of **2.5 Energy** requires one payer that can lose 2.5 without going below its current minimum.\n\nProduction checks affordability when queued and again at Job start. Queueing takes nothing and reserves nothing. Cancelling started work does not refund its payment, and later balance changes do not stop paid work.\n\nA Reaction pays inside its immediate attempt. If an input is missing or an Outcome blocks, that attempt spends nothing. The Reaction stays waiting and can try again on a later tick while its Condition remains true."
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
