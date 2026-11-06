import type { Texture } from "three/webgpu";
import { match, P } from "ts-pattern";

/** Native image and DataTexture sources share dimensions, never atlas/trim coordinates. */
export const readTextureSizeFn = (texture: Texture) => {
	const image: unknown = texture.image;
	return match(image)
		.with(
			{
				width: P.number,
				height: P.number,
			},
			({ width, height }) => ({
				width,
				height,
			}),
		)
		.otherwise(() => ({
			width: 0,
			height: 0,
		}));
};
