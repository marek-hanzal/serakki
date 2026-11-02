import { Route } from "lucide-react";
import { useFormValidationIssues } from "~/item-authoring/ui/useFormValidationIssues";
import type { MoveOutcomeSchema } from "~/outcome/schema/MoveOutcomeSchema";
import { useLineAuthoringItems } from "~/production-authoring/ui/useLineAuthoringItems";
import { readStudioFormValidationErrorFn } from "~/studio-control/fn/readStudioFormValidationErrorFn";
import { StudioSearchCombobox } from "~/studio-control/ui/StudioSearchCombobox";

/** Explicit local UIDs must exist on every actual Self definition of this Line. */
export const MoveOutcomeFields = ({
	value,
	onChangeFn,
}: {
	readonly value: MoveOutcomeSchema.Type;
	readonly onChangeFn: (value: MoveOutcomeSchema.Type) => void;
}) => {
	const { selfSubjects } = useLineAuthoringItems();
	const issues = useFormValidationIssues(value);
	const profiles = (selfSubjects[0]?.moves ?? []).filter(({ uid }) =>
		selfSubjects.every((subject) => subject.moves?.some((move) => move.uid === uid)),
	);
	return (
		<StudioSearchCombobox
			label="Move profile"
			value={value.moveUid ?? ""}
			description="Automatic keeps an eligible weighted profile on Self. An explicit profile runs once, respects its Conditions and leaves the automatic choice unchanged. Each invocation makes at most one neighboring step or ordinary Apply/Receive contact."
			error={readStudioFormValidationErrorFn(issues, "moveUid")}
			options={[
				{
					id: "",
					label: "Automatic",
					terms: [
						"automatic",
						"weighted",
						"selected",
					],
				},
				...profiles.map((profile) => ({
					id: profile.uid,
					label: profile.title,
					terms: [
						profile.uid,
						profile.title,
					],
					meta: `Self: ${selfSubjects.map(({ title }) => title).join(", ")}`,
				})),
			]}
			displaySelectedLabel
			emptyLabel="No shared Move profiles on the actual Self definitions."
			renderPreviewFn={() => <Route className="size-4 shrink-0 text-accent" />}
			onChangeFn={(moveUid) => {
				if (moveUid === "") {
					const { moveUid: _, ...automatic } = value;
					onChangeFn(automatic);
				} else
					onChangeFn({
						...value,
						moveUid,
					});
			}}
		/>
	);
};
