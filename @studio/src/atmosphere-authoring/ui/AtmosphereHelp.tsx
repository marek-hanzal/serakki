import type { StudioPageHelp } from "~studio/authoring-shell/ui/StudioPageHelp";
import { Markdown } from "~/primitive/ui/Markdown";

export const AtmosphereHelp = {
	title: "Atmospheres",
	content: (
		<Markdown>
			{`**An Atmosphere defines a Board’s light and mood.** Assign it in a Space’s **Atmosphere** tab. Spaces can share one definition.

**Timeline** holds the named daily appearance phases. With no phases, Item lights supply the lighting. One phase keeps its appearance all day. Two or more phases form a loop that crosses midnight. Select a phase to see its appearance. Choose **Edit** or press **E** to edit the current section. **Create phase** starts at the next free minute outside an existing blend. Use **Preview time** in **General** to inspect any game time.

An **Atmosphere** Rule checks the selected Space’s Atmosphere. Leave or clear the optional phase for **Atmosphere only**, including an Atmosphere with no phases. A selected daily phase lasts from its start time until the next phase starts, through visual blends and across midnight. An Atmosphere change makes its target active immediately for either form, even while the visual transition continues. You can rename or retime a referenced phase. Remove its explicit Rule references before deleting it.

**Sun / Moon** strength controls celestial shadows and Material lighting. Their direction follows the game clock continuously, independently of phase blend windows. The Sun travels from 06:00 to 18:00 and the Moon from 18:00 to 06:00. Morning shadows point right, pass behind the artwork at noon and point left toward evening. Dawn and dusk crossfade the outgoing and incoming bodies over 90 minutes centered on 06:00 and 18:00; each body keeps moving during the fade.

General and Timeline share one draft. Save and Discard return to the current section.`}
		</Markdown>
	),
} satisfies StudioPageHelp.Content;
