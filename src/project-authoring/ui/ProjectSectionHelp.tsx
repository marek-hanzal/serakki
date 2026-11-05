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
					"Set the game's title, default dimensions for newly created Spaces and **Initial time**. Enter **13** for 13:00 or **13:30** for half past one. This sets the clock for a new game; loading a save restores its saved time. **Board** selects the starting Space and the Spaces to initialize. Each Space definition owns its starting cells. **Export** saves an editable copy of the whole project, and **Build** creates a Serapack that players can open.\n\n**Project ID** is how the game recognizes which saves belong to it. Changing it makes the game appear as a different game, with a separate set of saves. Changing the title does not do this."
				}
			</Markdown>
		),
	},
	images: {
		title: "Images",
		content: (
			<Markdown>
				{
					"**Resource roles** assign files from the project libraries to places in the game. Choose **Images** for the hero and About avatars here. Choose **Artwork** for the preview icon under **General**.\n\nUpload or replace files in the **Images** and **Artwork** libraries. Images keep their original shape. Artwork uses a square canvas."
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
						"Choose the **Starting Space** and the global Spaces to **Initialize at startup**. Those instances begin simulating immediately, even before the player visits them. Other global instances initialize on their first successful use. Inventory instances initialize through the owning Item's first interaction.\n\nThe Board preview edits the same named Space definition as the Spaces catalogue. Save keeps those edits and the startup selection together. Space definitions themselves have no global or Inventory mode."
					}
				</Markdown>
				<Markdown>
					{
						"### Editing the starting layout\n\nUse the tool panel beside the Board. **Move** drags Items without modifiers and swaps occupied cells. **Paint Item** keeps the selected Item as a brush for repeated click-and-drag placement; **Erase Items** removes placements. **Disable cells** and **Enable cells** draw the usable shape with the same brush gesture.\n\nMask painting keeps dimmed Item guides. Save removes Items left on disabled cells. Enable a cell again before saving to keep its Item. Width, height, mask and content remain one draft.\n"
					}
				</Markdown>
			</>
		),
	},
};
