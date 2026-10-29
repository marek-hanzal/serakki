import { StudioPageHelp } from "~/authoring-shell/ui/StudioPageHelp";
import { Markdown } from "~/ui/ui/Markdown";

export const TemplateHelp = () => (
	<StudioPageHelp
		title="Templates"
		content={
			<Markdown>
				{
					"**Templates are reusable Board layouts.** Choose a size, arrange the starting Items, and pick the lighting and mood. In **Project → Board**, assign a Template to each Space where you want to use it. Several Spaces can start with the same layout.\n\n### Arrange the Board\nUse **General** to name the Template and set its width and height. In **Board**, click an empty cell to add an Item, hold **Alt/Cmd** and drag an Item to move it, or right-click to remove it.\n\nFor example, make a **Forest clearing** with Trees and a Campfire, then assign it to Space 0 as the player's starting area. You can reuse it for another Space; each area starts with its own Items.\n\n### Choose the mood\nUse **Atmosphere** to choose the Board's colors and lighting. Follow its link to adjust the look. Templates that share an Atmosphere share those lighting settings too. For example, an outdoor Template can follow the day and night, while a Cave uses fixed, dim lighting.\n\nEach Template has its own size. Changing the project's default Board size only affects Templates you create afterward."
				}
			</Markdown>
		}
	/>
);
