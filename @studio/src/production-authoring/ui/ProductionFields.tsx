import { ResourceReferenceControl } from "~studio/authoring-form/ui/ResourceReferenceControl";
import { EyeOff, List } from "lucide-react";
import { Markdown } from "~/primitive/ui/Markdown";
import type { ProductionDraft } from "~studio/production-authoring/type/ProductionDraft";
import { useFormValidationIssues } from "~studio/item-authoring/ui/useFormValidationIssues";
import { StudioChoiceControl } from "~studio/studio-control/ui/StudioChoiceControl";
import { StudioDurationControl } from "~studio/studio-control/ui/StudioDurationControl";
import { ConditionControl } from "~studio/condition/ui/ConditionControl";
import { LineFields } from "~studio/production-authoring/ui/LineFields";
import { readStudioFormValidationErrorFn } from "~studio/studio-control/fn/readStudioFormValidationErrorFn";
import { StudioRootCard } from "~studio/authoring-shell/ui/StudioRootCard";
import { FormSectionDivider } from "~studio/studio-control/ui/FormSectionDivider";

export namespace ProductionFields {
	export type Change = Partial<Omit<ProductionDraft.Production, "uid">>;
}

/** Edits the timed Line and its Production settings in the same draft. */
export const ProductionFields = ({
	line,
	onChangeFn,
}: {
	readonly line: ProductionDraft.Production;
	readonly onChangeFn: (change: ProductionFields.Change) => void;
}) => {
	const issues = useFormValidationIssues(line);
	return (
		<div
			className="grid gap-[var(--ak-viewport-gap)]"
			data-ui="ProductionFields"
		>
			<LineFields
				value={line}
				onChangeFn={onChangeFn}
			/>
			<StudioRootCard dataUi="StudioFormCard">
				<FormSectionDivider title="Production Line" />
				<div className="grid gap-4">
					<ResourceReferenceControl
						label="Artwork"
						clearLabel="Clear"
						emptyLabel="No artwork matches this search."
						resourceType="artwork"
						optional
						value={line.artwork ?? 0}
						error={readStudioFormValidationErrorFn(issues, "artwork")}
						onChangeFn={(artwork) =>
							onChangeFn({
								artwork: artwork || undefined,
							})
						}
					/>
				</div>
				<div className="grid grid-cols-2 items-start gap-4">
					<div className="grid min-w-0 gap-2">
						<StudioDurationControl
							label="Duration (mm:ss)"
							name="production.runtimeMs"
							min={0}
							step={100}
							description="Fixed work time captured at start. All Jobs finish on an eligible simulation step, including 00:00. Run while controls pause and resume."
							value={line.runtimeMs}
							error={readStudioFormValidationErrorFn(issues, "runtimeMs")}
							onChangeFn={(runtimeMs) =>
								onChangeFn({
									runtimeMs,
								})
							}
						/>
					</div>
					<StudioChoiceControl
						label="Interface"
						value={line.ui}
						error={readStudioFormValidationErrorFn(issues, "ui")}
						onChangeFn={(ui) =>
							onChangeFn({
								ui,
							})
						}
						options={[
							{
								value: "default",
								label: "Detailed",
								icon: List,
								description: "Show the Line's inputs.",
							},
							{
								value: "simple",
								label: "Simple",
								icon: EyeOff,
								description:
									"Hide inputs while keeping work controls and requirements.",
							},
						]}
						description={
							<Markdown>
								{
									"**Detailed** shows the Line's inputs. **Simple** keeps the work controls visible and hides the inputs. The requirements still apply."
								}
							</Markdown>
						}
					/>
				</div>
			</StudioRootCard>
			<StudioRootCard dataUi="StudioFormCard">
				<ConditionControl
					label="Available"
					optional
					value={line.available}
					error={readStudioFormValidationErrorFn(issues, "available")}
					onChangeFn={(available) =>
						onChangeFn({
							available,
						})
					}
					description="Required to start this recipe."
				/>
				<ConditionControl
					label="Run while"
					optional
					value={line.runWhile}
					error={readStudioFormValidationErrorFn(issues, "runWhile")}
					onChangeFn={(runWhile) =>
						onChangeFn({
							runWhile,
						})
					}
					description="Required to start and continue work. Work pauses while this condition is false."
				/>
				<ConditionControl
					label="Visible"
					optional
					value={line.visible}
					error={readStudioFormValidationErrorFn(issues, "visible")}
					onChangeFn={(visible) =>
						onChangeFn({
							visible,
						})
					}
					description="Show this Line when the selected Condition passes. Without a Condition it is always visible. Visibility never pauses work."
				/>
			</StudioRootCard>
		</div>
	);
};
