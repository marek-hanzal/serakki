import { Markdown } from "~/ui/ui/Markdown";
import type { MaterialSchema } from "~/production-input/schema/MaterialSchema";
import { QueryDistanceControl } from "~/production-authoring/ui/QueryDistanceControl";
import { SelectorControl } from "~/production-authoring/ui/SelectorControl";
import { SectionEnd } from "~/ui/ui/SectionEnd";
import { StudioNumberControl } from "~/studio-control/ui/StudioNumberControl";
import type { StudioFormValidationIssue } from "~/studio-control/type/StudioFormValidationIssue";
import { readStudioFormValidationErrorFn } from "~/studio-control/fn/readStudioFormValidationErrorFn";

/** Edits a material requirement and its exact per-attempt quantity. */
export const InputControl = ({
	input,
	issues = [],
	onChangeFn,
}: {
	readonly input: MaterialSchema.Type;
	readonly issues?: ReadonlyArray<StudioFormValidationIssue>;
	readonly onChangeFn: (input: MaterialSchema.Type) => void;
}) => {
	return (
		<article className="grid gap-4">
			<div className="grid gap-3">
				<SelectorControl
					description={
						<Markdown>
							{
								"The matching material or tool required by this input.\n\nProduction delivers the selected items before work starts. **Consume** spends them; **Reserve** keeps them for the Job and returns them afterward.\n\nA Reaction selects available matching items directly from the Board. Consume spends them inside its immediate attempt; Reserve checks their presence and leaves them in place. Missing materials leave the Reaction waiting for a later tick while its Condition remains true."
							}
						</Markdown>
					}
					error={readStudioFormValidationErrorFn(issues, "query", "selector")}
					label="Required item"
					value={input.query.selector}
					onChangeFn={(selector) =>
						onChangeFn({
							...input,
							query: {
								...input.query,
								selector,
							},
						})
					}
				/>
				<div className="grid grid-cols-2 items-start gap-3">
					<StudioNumberControl
						error={readStudioFormValidationErrorFn(issues, "quantity")}
						description="The exact number of matching items required for one run. Use a positive whole number."
						label="Quantity"
						min={1}
						value={input.quantity}
						onChangeFn={(quantity) =>
							onChangeFn({
								...input,
								quantity,
							})
						}
					/>
					<div className="flex min-w-0 justify-end">
						<QueryDistanceControl
							error={readStudioFormValidationErrorFn(issues, "query", "distance")}
							value={input.query}
							onChangeFn={(query) =>
								onChangeFn({
									...input,
									query,
								})
							}
						/>
					</div>
				</div>
			</div>
			<SectionEnd />
		</article>
	);
};
