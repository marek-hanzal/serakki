import type { z } from "zod";
import { Shuffle, Target } from "lucide-react";
import { match } from "ts-pattern";
import { useFormValidation } from "~studio/item-authoring/ui/useFormValidation";
import type { MoveOutcomeSchema } from "~/outcome/schema/MoveOutcomeSchema";
import { SelectorControl } from "~studio/item-definition/ui/SelectorControl";
import { readStudioFormValidationErrorFn } from "~studio/studio-control/fn/readStudioFormValidationErrorFn";
import { StudioChoiceControl } from "~studio/studio-control/ui/StudioChoiceControl";

/** Destination and selector belong directly to this Move Outcome. */
export const MoveOutcomeFields = ({
	path,
	value,
	onChangeFn,
}: {
	readonly path: ReadonlyArray<PropertyKey>;
	readonly value: z.infer<typeof MoveOutcomeSchema>;
	readonly onChangeFn: (value: z.infer<typeof MoveOutcomeSchema>) => void;
}) => {
	const { issues } = useFormValidation(path);
	return (
		<div
			className="grid min-w-0 gap-4"
			data-ui="MoveOutcomeFields"
		>
			<StudioChoiceControl
				label="Destination"
				value={value.target === undefined ? "wander" : "target"}
				options={[
					{
						value: "wander",
						label: "Wander",
						icon: Shuffle,
						description: "Move around without a target.",
					},
					{
						value: "target",
						label: "Target",
						icon: Target,
						description: "Move toward the nearest matching Item.",
					},
				]}
				description="Each invocation uses this destination and makes at most one neighboring step. The calling Line owns timing and costs."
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
					error={readStudioFormValidationErrorFn(issues, "target")}
					onChangeFn={(target) =>
						onChangeFn({
							...value,
							target,
						})
					}
				/>
			)}
		</div>
	);
};
