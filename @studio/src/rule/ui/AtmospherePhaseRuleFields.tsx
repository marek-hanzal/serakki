import { Clock, Map as MapIcon } from "lucide-react";
import { match } from "ts-pattern";
import { AtmosphereSelector } from "~studio/atmosphere-authoring/ui/AtmosphereSelector";
import { useStudioProject } from "~studio/authoring-session/ui/useStudioProject";
import { formatGameTimeFn } from "~studio/game-time/fn/formatGameTimeFn";
import type { RuleSchema } from "~/rule/schema/RuleSchema";
import { SpaceSelector } from "~studio/space-authoring/ui/SpaceSelector";
import { StudioChoiceControl } from "~studio/studio-control/ui/StudioChoiceControl";
import { StudioSearchCombobox } from "~studio/studio-control/ui/StudioSearchCombobox";
import { readStudioFormValidationErrorFn } from "~studio/studio-control/fn/readStudioFormValidationErrorFn";
import type { StudioFormValidationIssue } from "~studio/studio-control/type/StudioFormValidationIssue";

/** Phase UIDs are local to their Atmosphere, so choosing another Atmosphere clears the phase. */
export const AtmospherePhaseRuleFields = ({
	value: rule,
	validationIssues,
	onChangeFn,
}: {
	readonly value: Extract<
		RuleSchema.Type,
		{
			readonly type: "atmosphere-phase";
		}
	>;
	readonly validationIssues: ReadonlyArray<StudioFormValidationIssue>;
	readonly onChangeFn: (
		value: Extract<
			RuleSchema.Type,
			{
				readonly type: "atmosphere-phase";
			}
		>,
	) => void;
}) => {
	const { config } = useStudioProject();
	const atmosphere = config.atmospheres.find(({ uid }) => uid === rule.atmosphereUid);
	const phases = atmosphere?.lighting.phases ?? [];
	return (
		<div
			className="grid gap-3"
			data-ui="AtmospherePhaseRuleFields"
		>
			<StudioChoiceControl
				label="Check in"
				description="The physical origin is where this action runs, including Inventories. A named Space selects its global instance."
				error={readStudioFormValidationErrorFn(validationIssues, "space", "type")}
				value={rule.space.type}
				options={[
					{
						value: "origin",
						label: "Physical origin",
						icon: MapIcon,
						description: "Check where this action runs, including inside an Inventory.",
					},
					{
						value: "space",
						label: "Named Space",
						icon: MapIcon,
						description: "Check the selected Space's global instance.",
					},
				]}
				onChangeFn={(type) => {
					if (type === rule.space.type) return;
					onChangeFn({
						...rule,
						space: match(type)
							.with("origin", (type) => ({
								type,
							}))
							.with("space", (type) => ({
								type,
								spaceUid: 0,
							}))
							.exhaustive(),
					});
				}}
			/>
			{match(rule.space)
				.with(
					{
						type: "space",
					},
					({ spaceUid }) => (
						<SpaceSelector
							spaces={config.spaces}
							value={spaceUid}
							error={readStudioFormValidationErrorFn(
								validationIssues,
								"space",
								"spaceUid",
							)}
							onChangeFn={(spaceUid) =>
								onChangeFn({
									...rule,
									space: {
										type: "space",
										spaceUid,
									},
								})
							}
						/>
					),
				)
				.with(
					{
						type: "origin",
					},
					() => null,
				)
				.exhaustive()}
			<div className="grid grid-cols-2 gap-4">
				<AtmosphereSelector
					atmospheres={config.atmospheres}
					value={rule.atmosphereUid}
					error={readStudioFormValidationErrorFn(validationIssues, "atmosphereUid")}
					onChangeFn={(atmosphereUid) => {
						if (atmosphereUid === rule.atmosphereUid) return;
						onChangeFn({
							...rule,
							atmosphereUid,
							phaseUid: undefined,
						});
					}}
				/>
				<StudioSearchCombobox
					label="Phase"
					onClearFn={() =>
						onChangeFn({
							...rule,
							phaseUid: undefined,
						})
					}
					description="Leave empty for Atmosphere only. A selected phase lasts from its start time until the next phase starts, including daily blends. Atmosphere changes are observed immediately, including during visual transitions."
					clearLabel="Use Atmosphere only"
					disabled={atmosphere === undefined}
					placeholder={
						atmosphere === undefined ? "Choose an Atmosphere first" : "Atmosphere only"
					}
					emptyLabel="No matching phases"
					displaySelectedLabel
					optionContentLayout="inline"
					value={rule.phaseUid ?? 0}
					error={readStudioFormValidationErrorFn(validationIssues, "phaseUid")}
					options={phases.map(({ uid, title, timeOfDayMs }) => {
						const timeLabel = formatGameTimeFn(timeOfDayMs);
						return {
							id: uid,
							label: phases.length === 1 ? "All day" : timeLabel,
							meta: title,
							terms: [
								uid,
								title,
								timeLabel,
							],
						};
					})}
					renderPreviewFn={() => <Clock className="size-5 text-accent" />}
					onChangeFn={(phaseUid) =>
						onChangeFn({
							...rule,
							phaseUid: phaseUid === 0 ? undefined : phaseUid,
						})
					}
				/>
			</div>
		</div>
	);
};
