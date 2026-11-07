import { useFormSession } from "~/item-authoring/ui/useFormSession";
import { Factory, Info, MousePointer2, Play } from "lucide-react";

/** Presentation and primary activation are independent, explicit authored choices. */
export const ItemInterfaceField = () => {
	const { form } = useFormSession();
	return (
		<>
			<form.AppField name="ui">
				{(field) => (
					<field.ChoiceField
						label="Item interface"
						description="Choose the presentation opened by this Item and every reference to it. This choice does not enable or disable gameplay."
						options={[
							{
								label: "Detail",
								icon: Info,
								value: "detail",
								description: "Show Item information without Production controls.",
							},
							{
								label: "Simple Production",
								icon: Play,
								value: "simple-production",
								description:
									"Show the visible effective Default Line as a single action.",
							},
							{
								label: "Production",
								icon: Factory,
								value: "production",
								description:
									"Show all visible Production Lines with their work controls.",
							},
						]}
					/>
				)}
			</form.AppField>
			<form.AppField name="trigger">
				{(field) => (
					<field.ChoiceField
						label="Primary activation"
						description="Open shows the selected interface. Default Production immediately starts its current Default when the owner is idle and every requirement is ready; otherwise it opens the interface. References always open the interface."
						options={[
							{
								label: "Open",
								icon: MousePointer2,
								value: "open",
								description: "Open the selected Item interface when clicked.",
							},
							{
								label: "Default Production",
								icon: Play,
								value: "default-production",
								description:
									"Start the effective Default Line on click, or open the interface when it cannot start.",
							},
						]}
					/>
				)}
			</form.AppField>
		</>
	);
};
