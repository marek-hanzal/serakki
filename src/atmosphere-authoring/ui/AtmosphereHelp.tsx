import type { StudioPageHelp } from "~/authoring-shell/ui/StudioPageHelp";
import { Markdown } from "~/ui/ui/Markdown";

export const AtmosphereHelp = {
	title: "Atmospheres",
	content: (
		<Markdown>
			{
				"**An Atmosphere sets the light that reaches an entire Board.** Assign it in a Template's **Atmosphere** tab. Several Templates can share one Atmosphere; editing it changes all of them.\n\n**Choose a lighting mode in General.**\n\n- **Off** supplies no ambient light. Surfaces stay dark unless an Item lights them.\n- **Fixed** keeps the chosen Board and Item lighting throughout the day, useful for caves or interiors.\n- **Day / night cycle** follows the game clock, blending the **Day** and **Night** settings during dawn and dusk.\n\n**Light the ground and Items separately.** Each Day, Night or Fixed setting has **Board ambient** for the ground and **Item ambient** for the artwork. You can make the ground easier to see without brightening every Item. For example, a cave can have a visible blue ground while its Item artwork stays darker until a lamp shines on it.\n\n**Color and intensity work together.** White preserves surface colors; warm pink can suggest daylight, while blue or purple can create a night mood. Intensity **0** supplies no ambient light to that surface, while **1** supplies full-strength light. Local Item sources still illuminate both the ground and nearby artwork.\n\n**Brightness limit** sets how bright ambient and local Item lights can become together. Try **0.9** to keep overlapping lamps below full white. The limit belongs to the environment: a candle keeps its own light strength when moved between rooms. Shadows still reduce the light from their source, and other lamps can light the same area from another direction. Decorative Artwork glows keep their own settings.\n\n**Timing** chooses when the four visual phases start and how long they last. Enter **13** for 13:00, or **13:30**; a duration of **01:30** means one and a half game hours. These settings change the lighting, not the game clock or gameplay day/night rules. **Reset** restores the usual timing.\n\nAll tabs share one draft. **Save** saves them together. Switching lighting modes replaces mode-specific settings, so review the new values before saving."
			}
		</Markdown>
	),
} satisfies StudioPageHelp.Content;
