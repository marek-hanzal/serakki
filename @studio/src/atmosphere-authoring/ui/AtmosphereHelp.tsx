import type { StudioPageHelp } from "~studio/authoring-shell/ui/StudioPageHelp";
import { Markdown } from "~/primitive/ui/Markdown";

export const AtmosphereHelp = {
	title: "Atmospheres",
	content: (
		<Markdown>
			{`**An Atmosphere defines a Board’s light and mood.** Assign it in a Space’s **Atmosphere** tab. Spaces can share one definition.

**Timeline** holds the named daily appearance phases. With no phases, Item lights supply the lighting. One phase keeps its appearance all day. Two or more phases form a loop that crosses midnight. Select a phase to see its appearance. Choose **Edit** or press **E** to edit the current section. **Create phase** starts at the next free minute outside an existing blend. Use **Preview time** in **General** to inspect any game time.

An **Atmosphere** Rule checks the selected Space’s Atmosphere. Leave or clear the optional phase for **Atmosphere only**, including an Atmosphere with no phases. A selected daily phase lasts from its start time until the next phase starts, through visual blends and across midnight. An Atmosphere change makes its target active immediately for either form, even while the visual transition continues. You can rename or retime a referenced phase. Remove its explicit Rule references before deleting it.

**Transition duration** sets how far ahead of **Phase start** the whole scene starts changing from the previous appearance. A phase at 12:00 with a 00:30 blend changes continuously from 11:30 to 12:00. Lighting, fog, shadows, Bloom, Board AO and Background share the same linear progress across the entire scene. A duration of 00:00 applies the new appearance at its phase. Each blend must fit after the preceding phase, including across midnight.

**Appearance** owns the Board and Item ambient colors and intensities, saturation, brightness limit, Bloom, fog, directional shadows, Board AO and Background. The brightness limit caps lit surfaces before Bloom. Saturation ranges from 0 for grayscale through 1 for ordinary color to 2 for vivid. Lamps contribute their own saturation according to light energy.

**Sun / Moon** strength controls celestial shadows and Material lighting. Their direction follows the game clock continuously, independently of phase blend windows. The Sun travels from 06:00 to 18:00 and the Moon from 18:00 to 06:00. Morning shadows point right, pass behind the artwork at noon and point left toward evening. Dawn and dusk crossfade the outgoing and incoming bodies over 90 minutes centered on 06:00 and 18:00; each body keeps moving during the fade.

**Background** is the view behind the Board and its mask holes. Choose a color and optional repeating Material for each phase. **Board AO** adds contact shadow beneath the Board. White turns it off.

**General** owns the name, shadow capacity and shared Background period. Shadow capacity controls how much competing light fills shadows. Background period is seconds per horizontal Material repeat at normal playback speed. A period of 0 stops automatic drift. Pause stops it and Speed up accelerates it.

General and Timeline share one draft. Save and Discard return to the current section.`}
		</Markdown>
	),
} satisfies StudioPageHelp.Content;
