import { Markdown } from "~/ui/ui/Markdown";
import { useFormSession } from "~/item-authoring/ui/useFormSession";

/** Authors the item interface on the Item page. */
export const ItemInterfaceField = () => {
	const { form } = useFormSession();

	return (
		<form.AppField name="ui">
			{(field) => (
				<field.ChoiceField
					label="Item interface"
					description={
						<Markdown>
							{
								"Choose what happens when the player clicks this Item.\n\n- **Direct:** run the Default recipe straight from the Board. If it cannot run, the click does nothing.\n- **Simple:** open the Item's details with just the Default recipe and its controls. If there is no visible Default recipe, show the Item's information only.\n- **Default:** open the Item's details with all visible manual recipes so the player can choose.\n\nShift-click or middle-click runs the Default recipe; Ctrl-click fills its queue. In Simple and Default modes, these clicks open the Item's details if the recipe cannot run. Direct mode keeps the player on the Board instead.\n\nLinks from recipes can still open a Direct Item's details. Timers and merges work the same in all three modes."
							}
						</Markdown>
					}
					options={[
						{
							label: "Direct",
							value: "direct",
						},
						{
							label: "Simple",
							value: "simple",
						},
						{
							label: "Default",
							value: "default",
						},
					]}
				/>
			)}
		</form.AppField>
	);
};
