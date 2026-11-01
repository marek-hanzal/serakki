import { useStudioProject } from "~/authoring-session/ui/useStudioProject";
import { AtmosphereSelector } from "~/atmosphere-authoring/ui/AtmosphereSelector";
import { GameTimePeriodEnumSchema } from "~/game-time/schema/GameTimePeriodEnumSchema";
import { GameTimePhaseEnumSchema } from "~/game-time/schema/GameTimePhaseEnumSchema";
import type { RuleSchema } from "~/rule/schema/RuleSchema";
import { readStudioFormValidationErrorFn } from "~/studio-control/fn/readStudioFormValidationErrorFn";
import type { StudioFormValidationIssue } from "~/studio-control/type/StudioFormValidationIssue";
import { StudioChoiceControl } from "~/studio-control/ui/StudioChoiceControl";

/** The selected definition supplies a calendar independently of the Item's local environment. */
export const TimeFactRuleFields = ({
	value,
	onChangeFn,
	validationIssues,
}: {
	readonly value: Extract<
		RuleSchema.Type,
		{
			type: "time-fact";
		}
	>;
	readonly onChangeFn: (value: RuleSchema.Type) => void;
	readonly validationIssues: readonly StudioFormValidationIssue[];
}) => {
	const project = useStudioProject();
	return (
		<div
			className="grid gap-4"
			data-ui="TimeFactRuleFields"
		>
			<AtmosphereSelector
				atmospheres={project.config.atmospheres}
				value={value.atmosphereUid}
				error={readStudioFormValidationErrorFn(validationIssues, "atmosphereUid")}
				onChangeFn={(atmosphereUid) =>
					onChangeFn({
						...value,
						atmosphereUid,
					})
				}
			/>
			<StudioChoiceControl
				label="Time fact"
				error={readStudioFormValidationErrorFn(validationIssues, "fact")}
				description="Uses the shared game clock and this Atmosphere's cycle, wherever the action runs. Day begins at Dawn (morning), Night at Dusk (evening). Phase starts are included and ends excluded; durations follow the selected cycle. Fixed and Off supply no facts. Space assignments, transitions and visual travelling fronts do not change this check."
				value={value.fact}
				options={[
					...GameTimePeriodEnumSchema.options,
					...GameTimePhaseEnumSchema.options,
				].map((fact) => ({
					value: fact,
					label: `${fact.charAt(0).toUpperCase()}${fact.slice(1)}`,
				}))}
				onChangeFn={(fact) =>
					onChangeFn({
						...value,
						fact,
					})
				}
			/>
		</div>
	);
};
