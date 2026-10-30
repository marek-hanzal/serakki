import type { StudioPageHelp } from "~/authoring-shell/ui/StudioPageHelp";
import { Markdown } from "~/ui/ui/Markdown";

export const MaterialHelp = {
	title: "Materials",
	content: (
		<Markdown>
			{
				"**A Material describes how an Item surface responds to light.** Assign Materials to the base and optional overlay of an Item. Shared Materials update every Item that uses them.\n\n**Artwork** is the base color image. Every map uses an Artwork from the project library and must align with this image.\n\n**Normals** add surface direction. The map convention is +X right, +Y up, +Z toward the camera. Strength changes the relief; Influence blends the lit result with the flat surface response. Influence 0 keeps the flat lighting, 1 applies the full normal response.\n\n**Roughness** controls reflection spread: black is smooth, white is rough. **Metallic** marks metal areas: black is dielectric, white is metal. **Specular** controls dielectric reflection strength: black removes it, white gives the standard reflection. Metals derive their reflection color from the base Artwork.\n\nWithout a scalar map, Factor is the constant value. With a map, Factor multiplies its grayscale value. These maps contain raw values, not display colors. The renderer packs Roughness, Metallic and Specular into one RGB texture.\n\nAll tabs share one draft and Save. Remove a map to return to its constant value; removing the normal map restores flat surface lighting."
			}
		</Markdown>
	),
} satisfies StudioPageHelp.Content;
