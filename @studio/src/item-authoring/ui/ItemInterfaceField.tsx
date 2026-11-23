import { useFormSession } from "~studio/item-authoring/ui/useFormSession";
import { Factory, Info, MousePointer2, Play } from "lucide-react";
import { StudioChoiceControl } from "~studio/studio-control/ui/StudioChoiceControl";
import { readStudioFormValidationErrorFn } from "~studio/studio-control/fn/readStudioFormValidationErrorFn";

/** Presentation and primary activation are independent, explicit authored choices. */
export const ItemInterfaceField = () => {
	const { value, editFn, validationIssues } = useFormSession();
	return (
		<>
			<StudioChoiceControl
				label="Item interface"
				value={value.ui}
				error={readStudioFormValidationErrorFn(validationIssues, "ui")}
				onChangeFn={(ui) =>
					editFn({
						ui,
					})
				}
				description="Choose the presentation opened by this Item and every reference to it. This choice does not enable or disable gameplay."
				options={[
					{
						label: "Detail",
						icon: Info,
						value: "detail",
						description: "Show Item information without Production controls.",
					},
					{
						label: "Action",
						icon: Play,
						value: "action",
						description:
							"Show the Item’s single Production recipe as one action. Requires exactly one recipe.",
					},
					{
						label: "Production",
						icon: Factory,
						value: "production",
						description: "Show all visible Production Lines with their work controls.",
					},
				]}
			/>
			<StudioChoiceControl
				label="Primary activation"
				value={value.trigger}
				error={readStudioFormValidationErrorFn(validationIssues, "trigger")}
				onChangeFn={(trigger) =>
					editFn({
						trigger,
					})
				}
				description="Open shows the selected interface. Action starts the Item’s single recipe when the owner is idle and every requirement is ready; otherwise it opens the interface."
				options={[
					{
						label: "Open",
						icon: MousePointer2,
						value: "open",
						description: "Open the selected Item interface when clicked.",
					},
					{
						label: "Action",
						icon: Play,
						value: "action",
						description:
							"Start the Item’s single recipe on click, or open the interface when it cannot start. Requires exactly one recipe.",
					},
				]}
			/>
		</>
	);
};
