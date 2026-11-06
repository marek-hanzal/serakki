import type { CounterSchema } from "~/counter/schema/CounterSchema";
import { InfluenceCollectionControl } from "~/influence/ui/InfluenceCollectionControl";
import { readStudioFormValidationErrorFn } from "~/studio-control/fn/readStudioFormValidationErrorFn";
import type { StudioFormValidationIssue } from "~/studio-control/type/StudioFormValidationIssue";
import { StudioFormCard } from "~/studio-control/ui/StudioFormCard";
import { StudioNumberControl } from "~/studio-control/ui/StudioNumberControl";
import { StudioTextControl } from "~/studio-control/ui/StudioTextControl";

/** One local definition participates in the surrounding Item's Save and Discard. */
export const CounterFields = ({
	value,
	validationIssues,
	onChangeFn,
}: {
	readonly value: CounterSchema.Type;
	readonly validationIssues: readonly StudioFormValidationIssue[];
	readonly onChangeFn: (value: CounterSchema.Type) => void;
}) => (
	<div
		className="grid min-w-0 gap-4"
		data-ui="CounterFields"
	>
		<StudioFormCard>
			<StudioTextControl
				label="Name"
				name={`counter-${value.uid}-title`}
				value={value.title}
				clearLabel="Clear"
				description="The English name shown in Studio and to players. Pack translations can give it a name in each supported language. Renaming keeps its references."
				error={readStudioFormValidationErrorFn(validationIssues, "title")}
				onChangeFn={(title) =>
					onChangeFn({
						...value,
						title,
					})
				}
			/>
			<StudioNumberControl
				label="Initial value"
				name={`counter-${value.uid}-initial`}
				value={value.initial}
				step={0.01}
				min={-1_000_000}
				max={1_000_000}
				clearLabel="Clear"
				description="The value for a newly created instance. Enter it explicitly within the base bounds. Saved instances keep their current values."
				error={readStudioFormValidationErrorFn(validationIssues, "initial")}
				onChangeFn={(initial) =>
					onChangeFn({
						...value,
						initial,
					})
				}
			/>
			<div className="grid gap-3">
				{(
					[
						"min",
						"max",
					] as const
				).map((bound) => {
					const limit = value[bound];
					return (
						<div
							key={bound}
							className="grid min-w-0 grid-cols-2 items-start gap-4"
						>
							<StudioNumberControl
								label={bound === "min" ? "Minimum" : "Maximum"}
								name={`counter-${value.uid}-${bound}`}
								value={limit?.base ?? Number.NaN}
								step={0.01}
								min={-1_000_000}
								max={1_000_000}
								required={false}
								clearLabel="Clear"
								description={
									bound === "min"
										? "Leave empty to allow negative values down to the technical limit. At least one bound is required. Clearing this bound also removes its Influences."
										: "Leave empty to allow values up to the technical limit. Clearing this bound also removes its Influences."
								}
								error={
									validationIssues.find(
										({ path }) => path.length === 1 && path[0] === bound,
									)?.message ??
									readStudioFormValidationErrorFn(validationIssues, bound, "base")
								}
								onClearFn={
									limit === undefined
										? undefined
										: () =>
												onChangeFn({
													...value,
													[bound]: undefined,
												})
								}
								onChangeFn={(base) => {
									if (limit === undefined && Number.isNaN(base)) return;
									onChangeFn({
										...value,
										[bound]: {
											...limit,
											base,
										},
									});
								}}
							/>
							<div className="min-w-0 pt-5">
								<InfluenceCollectionControl
									ownerUid={value.uid}
									target={bound === "min" ? "minimum" : "maximum"}
									value={limit?.influences}
									onChangeFn={
										limit === undefined || Number.isNaN(limit.base)
											? undefined
											: (influences) =>
													onChangeFn({
														...value,
														[bound]: {
															...limit,
															influences,
														},
													})
									}
								/>
							</div>
						</div>
					);
				})}
			</div>
		</StudioFormCard>
	</div>
);
