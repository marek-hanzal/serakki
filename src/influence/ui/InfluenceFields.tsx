import { Clock3, Plus, Sparkles, Trash2, X } from "lucide-react";
import { useMemo } from "react";
import { match } from "ts-pattern";
import { ConditionControl } from "~/condition/ui/ConditionControl";
import type { InfluenceDraft } from "~/influence/type/InfluenceDraft";
import { readStudioFormValidationErrorFn } from "~/studio-control/fn/readStudioFormValidationErrorFn";
import type { StudioFormValidationIssue } from "~/studio-control/type/StudioFormValidationIssue";
import { StudioValueField } from "~/studio-control/ui/StudioValueField";
import { StudioFormCard } from "~/studio-control/ui/StudioFormCard";
import { StudioFormSectionDivider } from "~/studio-control/ui/StudioFormSectionDivider";
import { StudioIconButton } from "~/studio-control/ui/StudioIconButton";
import { StudioNumberControl } from "~/studio-control/ui/StudioNumberControl";
import { StudioSecondsControl } from "~/studio-control/ui/StudioSecondsControl";
import { StudioTextControl } from "~/studio-control/ui/StudioTextControl";
import { ActionMenu } from "~/ui/ui/ActionMenu";
import { Status } from "~/ui/ui/Status";

/** One Item-owned definition; only the parent form saves its Condition and change. */
export const InfluenceFields = ({
	value,
	validationIssues,
	onChangeFn,
}: {
	readonly value: InfluenceDraft;
	readonly validationIssues: ReadonlyArray<StudioFormValidationIssue>;
	readonly onChangeFn: (value: InfluenceDraft) => void;
}) => {
	const modifier = value.modifier;
	const addOptions = useMemo(
		() => [
			{
				id: "duration-multiplier",
				label: "Multiply duration",
				description: "Scale duration by a factor, such as 0.5 for half the time.",
				icon: <X className="size-5" />,
				onSelectFn: () =>
					onChangeFn({
						...value,
						modifier: {
							type: "duration-multiplier",
							multiplier: 1,
						},
					}),
			},
			{
				id: "duration-adjustment",
				label: "Add time",
				description: "Add or subtract a fixed amount of time.",
				icon: <Clock3 className="size-5" />,
				onSelectFn: () =>
					onChangeFn({
						...value,
						modifier: {
							type: "duration-adjustment",
							adjustMs: 0,
						},
					}),
			},
			...(
				[
					"min",
					"max",
				] as const
			).flatMap((bound) => [
				{
					id: `counter-${bound}-multiplier`,
					label: `Multiply ${bound === "min" ? "minimum" : "maximum"}`,
					description: "Scale one Counter bound by a positive factor.",
					icon: <X className="size-5" />,
					onSelectFn: () =>
						onChangeFn({
							...value,
							modifier: {
								type: "counter-multiplier",
								bound,
								multiplier: 1,
							},
						}),
				},
				{
					id: `counter-${bound}-adjustment`,
					label: `Adjust ${bound === "min" ? "minimum" : "maximum"}`,
					description: "Raise or lower one Counter bound by a fixed amount.",
					icon: <Plus className="size-5" />,
					onSelectFn: () =>
						onChangeFn({
							...value,
							modifier: {
								type: "counter-adjustment",
								bound,
								adjust: 0,
							},
						}),
				},
			]),
		],
		[
			onChangeFn,
			value,
		],
	);
	return (
		<div
			className="grid gap-4"
			data-ui="InfluenceFields"
		>
			<StudioFormCard>
				<StudioTextControl
					name="influence-title"
					label="Name"
					error={readStudioFormValidationErrorFn(validationIssues, "title")}
					clearLabel="Clear"
					description="A recognizable name for this positive or negative influence."
					value={value.title}
					onChangeFn={(title) =>
						onChangeFn({
							...value,
							title,
						})
					}
				/>
				<ConditionControl
					label="Condition"
					value={value.conditionUid}
					error={readStudioFormValidationErrorFn(validationIssues, "conditionUid")}
					onChangeFn={(conditionUid) =>
						onChangeFn({
							...value,
							conditionUid,
						})
					}
				/>
			</StudioFormCard>
			<StudioFormCard>
				<StudioFormSectionDivider
					title="Change"
					action={
						modifier === undefined ? (
							<ActionMenu
								options={addOptions}
								renderTriggerFn={(menuProps) => (
									<StudioIconButton
										{...menuProps}
										type="button"
										data-action="add influence change"
										title="Add a change"
									>
										<Plus className="size-5" />
									</StudioIconButton>
								)}
							/>
						) : (
							<StudioIconButton
								type="button"
								data-action="remove influence change"
								title="Remove change"
								onClick={() =>
									onChangeFn({
										...value,
										modifier: undefined,
									})
								}
							>
								<Trash2 className="size-4" />
							</StudioIconButton>
						)
					}
				/>
				{match(modifier)
					.with(undefined, () => (
						<StudioValueField
							as="div"
							label="Change"
							labelVisible={false}
							error={readStudioFormValidationErrorFn(validationIssues, "modifier")}
						>
							<Status
								dataUi="InfluenceChangeEmpty"
								icon={Sparkles}
								size="large"
								variant="flat"
								title="Add a change"
							/>
						</StudioValueField>
					))
					.with(
						{
							type: "counter-multiplier",
						},
						(current) => (
							<StudioNumberControl
								name="influence-counter-multiplier"
								label={`${current.bound === "min" ? "Minimum" : "Maximum"} multiplier`}
								error={readStudioFormValidationErrorFn(
									validationIssues,
									"modifier",
									"multiplier",
								)}
								clearLabel="Clear"
								description="A positive factor applied to this Counter bound. Multipliers combine before fixed adjustments. A missing bound cannot be multiplied."
								min={0.001}
								step={0.01}
								value={current.multiplier}
								onChangeFn={(multiplier) =>
									onChangeFn({
										...value,
										modifier: {
											...current,
											multiplier,
										},
									})
								}
							/>
						),
					)
					.with(
						{
							type: "counter-adjustment",
						},
						(current) => (
							<StudioNumberControl
								name="influence-counter-adjustment"
								label={`${current.bound === "min" ? "Minimum" : "Maximum"} adjustment`}
								error={readStudioFormValidationErrorFn(
									validationIssues,
									"modifier",
									"adjust",
								)}
								clearLabel="Clear"
								description="A positive amount raises this bound; a negative amount lowers it. Fixed adjustments follow multipliers. A missing bound cannot be adjusted."
								min={-1_000_000}
								max={1_000_000}
								step={0.01}
								value={current.adjust}
								onChangeFn={(adjust) =>
									onChangeFn({
										...value,
										modifier: {
											...current,
											adjust,
										},
									})
								}
							/>
						),
					)
					.with(
						{
							type: "duration-multiplier",
						},
						(current) => (
							<StudioNumberControl
								name="influence-multiplier"
								label="Duration multiplier"
								error={readStudioFormValidationErrorFn(
									validationIssues,
									"modifier",
									"multiplier",
								)}
								clearLabel="Clear"
								description="A positive factor: 0.5 halves duration, 1 leaves it unchanged, and 2 doubles it."
								min={0.001}
								step={0.01}
								value={current.multiplier}
								onChangeFn={(multiplier) =>
									onChangeFn({
										...value,
										modifier: {
											...current,
											multiplier,
										},
									})
								}
							/>
						),
					)
					.with(
						{
							type: "duration-adjustment",
						},
						(current) => (
							<StudioSecondsControl
								name="influence-adjustment"
								label="Time adjustment (seconds)"
								error={readStudioFormValidationErrorFn(
									validationIssues,
									"modifier",
									"adjustMs",
								)}
								clearLabel="Clear"
								description="A negative value shortens duration; a positive value lengthens it."
								value={current.adjustMs / 1000}
								onChangeFn={(seconds) =>
									onChangeFn({
										...value,
										modifier: {
											...current,
											adjustMs: Math.round(seconds * 1000),
										},
									})
								}
							/>
						),
					)
					.exhaustive()}
			</StudioFormCard>
		</div>
	);
};
