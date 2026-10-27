import { Markdown } from "~/ui/ui/Markdown";
import type { StudioPageHelp } from "~/authoring-shell/ui/StudioPageHelp";
import type { ProjectSectionId } from "~/project-authoring/type/ProjectSectionId";

export const ProjectSectionHelp: Record<ProjectSectionId, StudioPageHelp.Content> = {
	introduction: {
		title: "Introduction",
		content: (
			<Markdown>
				{
					"Write a Markdown welcome shown on each game entry, including with an existing save. Leave it empty to enter directly after the tutorial.\n\nEmbed a square Artwork with `![Caption](artwork:UID)` or an Image with its original proportions using `![Caption](image:UID)`. Copy the UID from the corresponding library. After saving, View lists missing letter images above the text; missing references do not block Save or Build."
				}
			</Markdown>
		),
	},
	general: {
		title: "Project",
		content: (
			<Markdown>
				{
					"Review the project's title, ID and storage sizes.\n\n**Project ID** is also the name used by saved games. Renaming it makes a new game to existing saves. Board opens its size and starting layout. **Export** saves a complete editable project, including Notes, originals and all media. **Build** creates the playable Serapack.\n"
				}
			</Markdown>
		),
	},
	images: {
		title: "Images",
		content: (
			<Markdown>
				{
					"Select existing Images for the launcher and game shell. Import, rename, replace and delete their files in the Images gallery.\n\nUnlike square Item Artwork, Images preserve their original dimensions and are loaded only when their surface requests them.\n"
				}
			</Markdown>
		),
	},
	board: {
		title: "Board",
		content: (
			<>
				<Markdown>
					{
						"Choose a **Template** for each **Space**. The template supplies its dimensions and starting items; the same template can be assigned to several spaces.\n\nUse **Space** to switch between nonnegative space numbers. Editing this board changes the selected template, including every assignment that uses it. Save commits the assignments and template together. Unassigned spaces start empty with the project’s default dimensions.\n"
					}
				</Markdown>
				<Markdown>
					{
						"### Editing the starting layout\n\n- **Click** an empty cell to choose an item.\n- **Right-click** removes one item.\n- Hold **Alt/Cmd** and drag, or use **Alt/Cmd + Arrow**, to move an item and replace the destination.\n- **Minus** or **Delete** removes the item.\n"
					}
				</Markdown>
			</>
		),
	},
};
