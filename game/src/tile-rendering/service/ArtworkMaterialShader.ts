import { Context } from "effect";
import type { createArtworkMaterialShaderFx } from "~/tile-rendering/fx/createArtworkMaterialShaderFx";

export const ArtworkMaterialShader =
	Context.Service<createArtworkMaterialShaderFx.Owner>("ArtworkMaterialShader");
