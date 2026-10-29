import { Markdown } from "~/ui/ui/Markdown";
import type { StudioPageHelp } from "~/authoring-shell/ui/StudioPageHelp";
import type { ProjectSectionId } from "~/project-authoring/type/ProjectSectionId";

export const ProjectSectionHelp: Record<ProjectSectionId, StudioPageHelp.Content> = {
	translations: {
		title: "Translations",
		content: (
			<Markdown>
				{
					"Add Czech or Simplified Chinese versions of your game's text. Write the original text in English, then choose a language and use **Export JSON** to save a translation file. Each entry contains the original text and a place for its translation.\n\nEdit the translations in that file, then use **Import JSON** to bring it back. The file decides which language is imported; the language selector is for export. Import replaces that language's translations and keeps the other languages.\n\nExport a fresh file after changing your game's text. It includes existing translations where they still match, so you can fill in the missing ones. Reimporting leaves out translations for text you have removed.\n\nImports are saved immediately. Use **Preview language** on the Studio Board to check the result in the game."
				}
			</Markdown>
		),
	},
	introduction: {
		title: "Introduction",
		content: (
			<Markdown>
				{
					"Write the welcome letter players see when they first enter a new game. Once they have seen it, loading that save skips the letter. Leave it empty to enter the game directly after the tutorial. **Markdown** lets you add headings, emphasis and links.\n\nTo include a picture, copy its **UID** (the code shown in the Artwork or Images library) and insert it in `![Caption](artwork:UID)` or `![Caption](image:UID)`. Artwork is square; Images keep their original shape.\n\nAfter saving, **View** lists any pictures it cannot find so you can fix the links. You can save or build the game while you work on those links."
				}
			</Markdown>
		),
	},
	general: {
		title: "Project",
		content: (
			<Markdown>
				{
					"Set the game's title, default Board size and **Initial time**. Enter **13** for 13:00 or **13:30** for half past one. This sets the clock for a new game; loading a save restores its saved time. **Board** chooses the starting layouts, **Export** saves an editable copy of the whole project, and **Build** creates a Serapack that players can open.\n\n**Project ID** is how the game recognizes which saves belong to it. Changing it makes the game appear as a different game, with a separate set of saves. Changing the title does not do this."
				}
			</Markdown>
		),
	},
	images: {
		title: "Images",
		content: (
			<Markdown>
				{
					"Choose the pictures used on the game's welcome screen and About page. Add or replace pictures in the **Images** library, then select them here.\n\nImages keep their original shape, so they work for wide or tall pictures. Use the **Artwork** library for square Item pictures."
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
						"Choose which **Template** each **Space** starts with. A Space is one of the game's Boards or storage areas. Its Template supplies the size and starting Items; several Spaces can use the same layout.\n\nChange the **Space** number to edit another starting area. Editing its Board also edits the selected Template, so other starting areas using that Template share the changes. **Save** saves the assignments and layouts together.\n\nA Space without a Template starts empty at the project's default Board size."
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
