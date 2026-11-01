import { useFormSession } from "~/item-authoring/ui/useFormSession";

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
								value: "detail",
							},
							{
								label: "Reaction",
								value: "reaction",
							},
							{
								label: "Simple Production",
								value: "simple-production",
							},
							{
								label: "Production",
								value: "production",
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
								value: "open",
							},
							{
								label: "Default Production",
								value: "default-production",
							},
						]}
					/>
				)}
			</form.AppField>
		</>
	);
};
