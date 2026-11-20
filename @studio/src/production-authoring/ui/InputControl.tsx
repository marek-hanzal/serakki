import { Markdown } from "~/primitive/ui/Markdown";
import type { MaterialSchema } from "~/production-input/schema/MaterialSchema";
import { QueryDistanceControl } from "~studio/production-authoring/ui/QueryDistanceControl";
import { SelectorControl } from "~studio/production-authoring/ui/SelectorControl";
import { StudioNumberControl } from "~studio/studio-control/ui/StudioNumberControl";
import type { StudioFormValidationIssue } from "~studio/studio-control/type/StudioFormValidationIssue";
import { readStudioFormValidationErrorFn } from "~studio/studio-control/fn/readStudioFormValidationErrorFn";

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
								"The matching Board items permanently consumed by this input. Every input needs its complete quantity, and one identity cannot fill two inputs.\n\nProduction consumes the whole cohort atomically at Job start. Immediate consumers pay inputs with their Outcomes; a blocked attempt spends nothing.\n\nReusable tools belong in an ordinary query Rule. Use Available when the tool is needed only at start, or Run while when it must remain present. Tools stay on the Board and can be shared. A running Production pauses when Run while fails and resumes when any matching tool satisfies it again."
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
					<QueryDistanceControl
						error={readStudioFormValidationErrorFn(issues, "query", "distance")}
						value={input.query.distance}
						onChangeFn={(distance) =>
							onChangeFn({
								...input,
								query: {
									...input.query,
									distance,
								},
							})
						}
					/>
				</div>
			</div>
		</article>
	);
};
