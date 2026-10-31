import { Markdown } from "~/ui/ui/Markdown";
import type { MaterialSchema } from "~/production-input/schema/MaterialSchema";
import { QueryDistanceControl } from "~/production-authoring/ui/QueryDistanceControl";
import { SelectorControl } from "~/production-authoring/ui/SelectorControl";
import { SectionEnd } from "~/ui/ui/SectionEnd";
import { StudioNumberControl } from "~/studio-control/ui/StudioNumberControl";
import type { StudioFormValidationIssue } from "~/studio-control/type/StudioFormValidationIssue";
import { readStudioFormValidationErrorFn } from "~/studio-control/fn/readStudioFormValidationErrorFn";

/** Edits the delivered material and its per-run quantity limits. */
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
								"The item delivered into this input.\n\nProduction waits for **Minimum**, then takes up to **Maximum**. **Consume** removes them when production finishes; **Reserve** returns them afterward.\n"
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
					<div className="grid min-w-0 grid-cols-2 gap-3">
						<StudioNumberControl
							error={readStudioFormValidationErrorFn(issues, "quantity", "min")}
							description={
								<Markdown>
									{
										"Fewest matching items needed before the line may start.\n\nSet **0** to allow a run without this material. The run may take up to **Maximum**, or all available matches when Maximum is empty.\n"
									}
								</Markdown>
							}
							label="Minimum"
							min={0}
							value={input.quantity.min}
							onChangeFn={(min) =>
								onChangeFn({
									...input,
									quantity: {
										...input.quantity,
										min,
										max:
											input.quantity.max !== undefined &&
											min > input.quantity.max
												? min
												: input.quantity.max,
									},
								})
							}
						/>
						<StudioNumberControl
							error={readStudioFormValidationErrorFn(issues, "quantity", "max")}
							description={
								<Markdown>
									{
										"Most items one run may consume or reserve.\n\nLeave empty to collect every available matching item. Material is selected once for each run; items appearing during delivery wait for the next run.\n"
									}
								</Markdown>
							}
							label="Maximum"
							required={false}
							min={0}
							value={input.quantity.max ?? Number.NaN}
							onChangeFn={(max) =>
								onChangeFn({
									...input,
									quantity: {
										min: Number.isNaN(max)
											? input.quantity.min
											: Math.min(input.quantity.min, max),
										max: Number.isNaN(max) ? undefined : max,
									},
								})
							}
						/>
					</div>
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
