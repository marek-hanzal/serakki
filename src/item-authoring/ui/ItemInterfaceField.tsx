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
								"**Direct** keeps the item visible on the Board. A plain click runs its effective Default line without opening Item Detail. Missing or unavailable actions do nothing; Board clicks never fall back to Detail. References from recipes, inputs and outputs open the same standard single-line Detail as Simple.\n\n**Simple** uses the standard vertical Detail with only the visible effective Default manual line, its inputs and work controls. It has no Default selection toggle; without a visible Default, it shows item information only. **Default** uses the same layout with all visible manual lines and their selection controls. A plain Board click opens Item Detail in both modes.\n\nShift+left click or middle click runs the Default line and Ctrl+click fills its queue. Simple and Default fall back to Detail when the action is unavailable; Direct never does. Without a Default line, no click starts production.\n\nLifetime, interval lines, Actions, movement and merges keep their own rules.\n"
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
