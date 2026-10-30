import type { StudioPageHelp } from "~/authoring-shell/ui/StudioPageHelp";
import { Markdown } from "~/ui/ui/Markdown";

export const MaterialHelp = {
	title: "Materials",
	content: (
		<Markdown>
			{
				"**A Material describes an Item surface, its response to light and its own emission.** Assign Materials to the base and optional overlay of an Item. Shared Materials update every Item that uses them.\n\n**Artwork** is the base color image. Every map uses an Artwork from the project library and must align with this image.\n\nNew Materials start with all five optional channels disabled. Each disabled tab explains its channel and offers **Enable**. **Disable** in the section bar removes the channel’s map and settings; enabling again starts from its defaults. **Discard** restores the saved Material. With all surface channels off, the Artwork uses ordinary flat lighting.\n\n**Normals** add surface direction. The map convention is +X right, +Y up, +Z toward the camera. Strength changes the relief; Influence blends the lit result with the flat surface response. Influence 0 keeps the flat lighting, 1 applies the full normal response.\n\n**Roughness** controls reflection spread: black is smooth, white is rough. **Metallic** marks metal areas: black is dielectric, white is metal. **Specular** controls dielectric reflection strength: black removes it, white gives the standard reflection. Metals derive their reflection color from the base Artwork.\n\nAn enabled scalar channel without a map uses Factor as its constant value. Disabled Roughness is fully rough, disabled Metallic is nonmetallic and disabled Specular has no dielectric reflection. With a map, Factor multiplies its grayscale value. These maps contain raw values, not display colors. The renderer packs Roughness, Metallic and Specular into one RGB texture.\n\n**Emissive** keeps selected parts visible even in complete darkness, without an Item light source. The optional map supplies sRGB emission color; black and transparent areas emit nothing. Without a map, Color covers the base Artwork silhouette. Color tints the map and Intensity sets its brightness. Bloom intensity and radius create a soft halo from the same emission. This visual effect does not illuminate nearby Items or the Board: configure Item Lighting separately.\n\nAll tabs share one draft and Save. Remove a scalar or emission map to return to its constant value. Normal requires a map before Save; Disable removes the entire channel."
			}
		</Markdown>
	),
} satisfies StudioPageHelp.Content;
