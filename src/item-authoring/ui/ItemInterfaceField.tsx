import { useFormSession } from "~/item-authoring/ui/useFormSession";
import { Factory, Info, MousePointer2, Play, Radar } from "lucide-react";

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
								label: "Reaction",
								icon: Radar,
								value: "reaction",
								description:
									"Show Reactions, their requirements and current readiness.",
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
									"Show all visible Production Lines with their work and queue controls.",
							},
						]}
					/>
				)}
			</form.AppField>
			<form.AppField name="trigger">
				{(field) => (
					<field.ChoiceField
						label="Primary activation"
						description="Open shows the selected interface. Default Production attempts its current Default; missing or unavailable work opens the interface instead. Accepted work may wait for ingredients and Autofill. Ctrl-click fills the queue only with this trigger; Shift-click and middle-click follow the same trigger. References always open the interface."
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
									"Queue the effective Default Line on click, or open the interface when it cannot be queued.",
							},
						]}
					/>
				)}
			</form.AppField>
		</>
	);
};
