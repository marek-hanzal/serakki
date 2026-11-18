import {
	DataTexture,
	LinearFilter,
	RGBAFormat,
	UnsignedByteType,
	type Texture,
} from "three/webgpu";
import { readTextureSizeFn } from "~/tile-rendering/fn/readTextureSizeFn";
import type { ArtworkShadowMask } from "~/tile-rendering/type/ArtworkShadowMask";

const disposed = new WeakSet<Texture>();
export const isTestTextureDisposed = (texture: Texture) => disposed.has(texture);

export const createTestTexture = (width = 16, height = width) => {
	const texture = new DataTexture(
		new Uint8Array(width * height * 4).fill(255),
		width,
		height,
		RGBAFormat,
		UnsignedByteType,
	);
	texture.generateMipmaps = false;
	texture.minFilter = texture.magFilter = LinearFilter;
	texture.needsUpdate = true;
	texture.addEventListener("dispose", () => disposed.add(texture));
	return texture;
};
export const createTestShadowMask = (texture: Texture): ArtworkShadowMask => ({
	texture,
	...readTextureSizeFn(texture),
	padding: 0,
});
