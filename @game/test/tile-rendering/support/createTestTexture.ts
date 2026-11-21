import {
	DataTexture,
	LinearFilter,
	RGBAFormat,
	UnsignedByteType,
} from "three/webgpu";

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
	return texture;
};
