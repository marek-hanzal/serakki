import type { StudioPageHelp } from "~/authoring-shell/ui/StudioPageHelp";
import { Markdown } from "~/ui/ui/Markdown";

export const AtmosphereHelp = {
	title: "Atmospheres",
	content: (
		<Markdown>
			{
				"**An Atmosphere gives a Board its lighting and mood.** It controls the ground colors, the color over Item artwork, broad areas of light and cast shadows. Assign it in a Template's **Atmosphere** tab. Several Templates can share one Atmosphere; editing it changes the look of all of them.\n\n**Choose a lighting mode in General.**\n\n- **Off** adds no atmosphere lighting or cast shadows and leaves the Board's base colors in place. Item light effects still work.\n- **Fixed** keeps one set of colors and one light position, useful for caves or interiors. Variation can still move; set **Animation repeats per game day** to **0** for a completely still look.\n- **Day / night cycle** follows the game clock, blending Day into Night and back. Dawn and Dusk add extra sunrise and sunset color.\n\n**Build the look.** In **Day**, **Night** or **Fixed**, Board colors, brightness and saturation affect the ground. Ambient light tints and darkens the whole scene. The light band adds a broad brighter area. Cast shadows stay attached to the feet of Item artwork. Item light effects, such as a candle's glow, keep their own color and brightness, even at night.\n\n**Variation** breaks the broad light into soft patches. Choose their arrangement, size, strength and movement. **Timing** chooses when the four visual phases start and how long they last. Enter **13** for 13:00, or **13:30**; a duration of **01:30** means one and a half game hours. These settings change the lighting, not the game clock or gameplay day/night rules. **Position** places the light and sets the shadow lean in Fixed mode.\n\nAll tabs share one draft. **Save** saves them together. Switching lighting modes replaces mode-specific settings, so review the new values before saving."
			}
		</Markdown>
	),
} satisfies StudioPageHelp.Content;
