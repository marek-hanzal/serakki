import { match } from "ts-pattern";
import { ConditionControl } from "~/condition/ui/ConditionControl";
import type { MoveSchema } from "~/item-move/schema/MoveSchema";
import { SelectorControl } from "~/production-authoring/ui/SelectorControl";
import { readStudioFormValidationErrorFn } from "~/studio-control/fn/readStudioFormValidationErrorFn";
import type { StudioFormValidationIssue } from "~/studio-control/type/StudioFormValidationIssue";
import { StudioChoiceControl } from "~/studio-control/ui/StudioChoiceControl";
import { StudioFormCard } from "~/studio-control/ui/StudioFormCard";
import { StudioNumberControl } from "~/studio-control/ui/StudioNumberControl";
import { StudioTextControl } from "~/studio-control/ui/StudioTextControl";

/** A profile shares its Item's draft and ordinary local Condition and selector controls. */
export const MoveFields = ({
	value,
	validationIssues,
	onChangeFn,
}: {
	readonly value: MoveSchema.Type;
	readonly validationIssues: readonly StudioFormValidationIssue[];
	readonly onChangeFn: (value: MoveSchema.Type) => void;
}) => (
	<div
		className="grid min-w-0 gap-4"
		data-ui="MoveFields"
	>
		<StudioFormCard>
			<StudioTextControl
				label="Name"
				name={`move-${value.uid}-title`}
				value={value.title}
				clearLabel="Clear"
				description="Name this behavior, such as Hunt sheep or Travel to the mine. A Move Outcome advances it once."
				error={readStudioFormValidationErrorFn(validationIssues, "title")}
				onChangeFn={(title) =>
					onChangeFn({
						...value,
						title,
					})
				}
			/>
			<div className="grid grid-cols-2 items-start gap-4">
				<ConditionControl
					label="Enable"
					value={value.enable}
					description="Required whenever this profile is invoked."
					error={readStudioFormValidationErrorFn(validationIssues, "enable")}
					onChangeFn={(enable) =>
						onChangeFn({
							...value,
							enable,
						})
					}
				/>
				<ConditionControl
					label="Disable"
					value={value.disable}
					description="A true Condition prevents this profile from being used."
					error={readStudioFormValidationErrorFn(validationIssues, "disable")}
					onChangeFn={(disable) =>
						onChangeFn({
							...value,
							disable,
						})
					}
				/>
			</div>
			<StudioNumberControl
				label="Weight"
				clearLabel="Clear"
				required
				min={1}
				max={999}
				value={value.weight}
				description="Relative chance when an automatic Move needs a new profile. It keeps that choice until its Conditions fail or Move Reroll clears it. An unreachable target does not change the profile."
				error={readStudioFormValidationErrorFn(validationIssues, "weight")}
				onChangeFn={(weight) =>
					onChangeFn({
						...value,
						weight,
					})
				}
			/>
		</StudioFormCard>
		<StudioFormCard>
			<StudioChoiceControl
				label="Destination"
				value={value.target === undefined ? "wander" : "target"}
				options={[
					{
						value: "wander",
						label: "Wander",
					},
					{
						value: "target",
						label: "Target",
					},
				]}
				description="Each invocation makes at most one neighboring step, including diagonals when both side cells are free. The calling Line owns timing and costs."
				onChangeFn={(mode) =>
					match(mode)
						.with("wander", () => {
							const { target: _, ...wandering } = value;
							onChangeFn(wandering);
						})
						.with("target", () =>
							onChangeFn({
								...value,
								target: value.target ?? {
									type: "any",
								},
							}),
						)
						.exhaustive()
				}
			/>
			{value.target === undefined ? null : (
				<SelectorControl
					label="Target"
					value={value.target}
					description="Approach the nearest reachable matching Item in this exact Space. Each Move searches again; contact uses ordinary Apply/Receive. Without a matching interaction, Self waits beside the target."
					error={readStudioFormValidationErrorFn(validationIssues, "target")}
					onChangeFn={(target) =>
						onChangeFn({
							...value,
							target,
						})
					}
				/>
			)}
		</StudioFormCard>
	</div>
);
