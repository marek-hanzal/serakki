// long-file: 470 lines; one material bake pipeline: resize, blur, mask, bloom and transmission kernels are private stages of the single ImageData-to-baked-maps contract; no other owner uses them.
export namespace bakeMaterialPixelsFn {
	export interface Input {
		readonly albedo: ImageData;
		readonly roughness?: ImageData;
		readonly metallic?: ImageData;
		readonly specular?: ImageData;
		readonly transmission?: {
			readonly density: number;
			readonly radius: number;
			readonly normalStrength: number;
		};
		readonly transmissionNormal?: ImageData;
		readonly translucency?: ImageData;
		readonly thickness?: ImageData;
		readonly emissive?: ImageData;
		readonly glow?: ImageData;
		readonly emissiveRadius?: number;
		readonly glowRadius?: number;
	}
}

const imageFn = (
	width: number,
	height: number,
	data: Uint8ClampedArray<ArrayBuffer>,
): ImageData => ({
	width,
	height,
	data,
	colorSpace: "srgb",
});

// Pixel-center bilinear magnification and area minification both filter premultiplied color.
const weightsFn = (length: number, target: number, position: number) => {
	if (target > length) {
		const center = ((position + 0.5) * length) / target - 0.5;
		const first = Math.floor(center),
			fraction = center - first;
		return [
			{
				index: Math.max(0, Math.min(length - 1, first)),
				weight: 1 - fraction,
			},
			{
				index: Math.max(0, Math.min(length - 1, first + 1)),
				weight: fraction,
			},
		];
	}
	const start = (position * length) / target,
		end = ((position + 1) * length) / target;
	return Array.from(
		{
			length: Math.ceil(end) - Math.floor(start),
		},
		(_, offset) => {
			const index = Math.floor(start) + offset;
			return {
				index,
				weight: Math.min(index + 1, end) - Math.max(index, start),
			};
		},
	);
};

const resizeFn = (image: ImageData, width: number, height: number): ImageData => {
	if (image.width === width && image.height === height) return image;
	const data = new Uint8ClampedArray(width * height * 4);
	const horizontal = Array.from(
		{
			length: width,
		},
		(_, x) => weightsFn(image.width, width, x),
	);
	const vertical = Array.from(
		{
			length: height,
		},
		(_, y) => weightsFn(image.height, height, y),
	);
	for (let y = 0; y < height; y++) {
		for (let x = 0; x < width; x++) {
			let red = 0,
				green = 0,
				blue = 0,
				alpha = 0,
				weight = 0;
			for (const sy of vertical[y] ?? []) {
				for (const sx of horizontal[x] ?? []) {
					const w = sy.weight * sx.weight;
					const offset = (sy.index * image.width + sx.index) * 4;
					const a = (image.data[offset + 3]! / 255) * w;
					red += image.data[offset]! * a;
					green += image.data[offset + 1]! * a;
					blue += image.data[offset + 2]! * a;
					alpha += a;
					weight += w;
				}
			}
			const offset = (y * width + x) * 4;
			if (alpha > 0) {
				data[offset] = red / alpha;
				data[offset + 1] = green / alpha;
				data[offset + 2] = blue / alpha;
			}
			data[offset + 3] = (alpha / weight) * 255;
		}
	}
	return imageFn(width, height, data);
};

const boxBlurFn = (
	input: Float32Array,
	width: number,
	height: number,
	radius: number,
	vertical: boolean,
) => {
	if (radius === 0) return input.slice();
	const output = new Float32Array(input.length);
	const length = vertical ? height : width,
		lines = vertical ? width : height;
	const stride = vertical ? width : 1,
		diameter = radius * 2 + 1;
	for (let line = 0; line < lines; line++) {
		const origin = vertical ? line : line * width;
		let sum = 0;
		for (let pos = 0; pos <= radius && pos < length; pos++)
			sum += input[origin + pos * stride] ?? 0;
		for (let pos = 0; pos < length; pos++) {
			output[origin + pos * stride] = sum / diameter;
			const leaving = pos - radius,
				entering = pos + radius + 1;
			if (leaving >= 0) sum -= input[origin + leaving * stride] ?? 0;
			if (entering < length) sum += input[origin + entering * stride] ?? 0;
		}
	}
	return output;
};

const gaussianFn = (input: Float32Array, width: number, height: number, sigma: number) => {
	let lower = Math.floor(Math.sqrt(4 * sigma * sigma + 1));
	if (lower % 2 === 0) lower--;
	const upper = lower + 2;
	const count = Math.round(
		(12 * sigma * sigma - 3 * lower * lower - 12 * lower - 9) / (-4 * lower - 4),
	);
	let output = input;
	for (let pass = 0; pass < 3; pass++) {
		const radius = ((pass < count ? lower : upper) - 1) / 2;
		output = boxBlurFn(output, width, height, radius, false);
		output = boxBlurFn(output, width, height, radius, true);
	}
	return output;
};

// Independent scalar fields share one opaque linear data texture (R cast, G contact, B 0, A 255);
// alpha never premultiplies either mask.
const maskImageFn = (
	shadow: Float32Array,
	contact: Float32Array,
	width: number,
	height: number,
) => {
	const data = new Uint8ClampedArray(width * height * 4);
	for (let index = 0; index < shadow.length; index++) {
		data[index * 4] = Math.max(0, Math.min(1, shadow[index]!)) * 255;
		data[index * 4 + 1] = Math.max(0, Math.min(1, contact[index]!)) * 255;
		data[index * 4 + 3] = 255;
	}
	return imageFn(width, height, data);
};

const masksFn = (albedo: ImageData) => {
	const ratio = Math.min(1, 512 / Math.max(albedo.width, albedo.height));
	const contentWidth = Math.max(1, Math.round(albedo.width * ratio));
	const contentHeight = Math.max(1, Math.round(albedo.height * ratio));
	const image = resizeFn(albedo, contentWidth, contentHeight);
	const maximumBlur = Math.max(1, Math.max(contentWidth, contentHeight) * 0.04);
	const padding = Math.ceil(maximumBlur * 3);
	const width = contentWidth + padding * 2,
		height = contentHeight + padding * 2;
	const alpha = new Float32Array(width * height);
	for (let y = 0; y < contentHeight; y++)
		for (let x = 0; x < contentWidth; x++)
			alpha[(y + padding) * width + x + padding] =
				image.data[(y * contentWidth + x) * 4 + 3]! / 255;
	const accumulated = new Float32Array(alpha.length);
	for (const [pass, sigma] of [
		maximumBlur,
		Math.max(1, maximumBlur * 0.3),
		1,
	].entries()) {
		const blurred = gaussianFn(alpha, width, height, sigma);
		for (let y = 0; y < height; y++) {
			const position = Math.max(0, Math.min(1, (y + 0.5 - padding) / contentHeight));
			const lower = Math.max(0, 1 - position / 0.55),
				upper = Math.max(0, (position - 0.55) / 0.45);
			let weight = 1 - lower - upper;
			if (pass === 0) weight = lower;
			if (pass === 2) weight = upper;
			for (let x = 0; x < width; x++) {
				const index = y * width + x;
				accumulated[index] = Math.min(1, accumulated[index]! + blurred[index]! * weight);
			}
		}
	}
	for (let y = 0; y < height; y++) {
		const p = Math.max(
			0,
			Math.min(1, (y + 0.5 - padding + maximumBlur * 2) / (contentHeight + maximumBlur * 2)),
		);
		const step = Math.min(31, Math.floor(p * 32)),
			blend = p * 32 - step;
		const lower = step / 32,
			upper = (step + 1) / 32;
		const a = 0.96 * (lower * lower * (3 - 2 * lower)) ** 1.2;
		const b = 0.96 * (upper * upper * (3 - 2 * upper)) ** 1.2;
		for (let x = 0; x < width; x++) {
			const index = y * width + x;
			accumulated[index] = accumulated[index]! * (a + (b - a) * blend);
		}
	}
	const sigma = Math.max(1, Math.max(contentWidth, contentHeight) * 0.018);
	const contact = gaussianFn(accumulated, width, height, sigma);
	for (let index = 0; index < contact.length; index++)
		contact[index] = Math.min(1, contact[index]! * 2);
	return {
		contentWidth,
		contentHeight,
		padding,
		image: maskImageFn(gaussianFn(alpha, width, height, sigma), contact, width, height),
	};
};

const halfFn = (bits: number) => {
	const exponent = (bits >>> 23) & 255;
	if (bits >>> 31 !== 0 || exponent < 102) return 0;
	const mantissa = bits & 0x7fffff;
	if (exponent < 113) {
		const shift = 126 - exponent;
		return ((mantissa | 0x800000) + 2 ** (shift - 1)) >>> shift;
	}
	return ((exponent - 112) << 10) + ((mantissa + 0x1000) >>> 13);
};

const bloomFn = (
	silhouette: ImageData | undefined,
	emissive: ImageData | undefined,
	radius: number | undefined,
) => {
	if (radius === undefined || radius === 0) return undefined;
	const size = 128,
		padding = Math.ceil(size * radius),
		width = size + padding * 2;
	const base = silhouette === undefined ? undefined : resizeFn(silhouette, size, size);
	const map = emissive === undefined ? undefined : resizeFn(emissive, size, size);
	const energy: Float32Array[] = Array.from(
		{
			length: 3,
		},
		() => new Float32Array(width * width),
	);
	for (let y = 0; y < size; y++)
		for (let x = 0; x < size; x++) {
			const source = (y * size + x) * 4,
				target = (y + padding) * width + x + padding;
			const alpha =
				((base?.data[source + 3] ?? 255) / 255) * ((map?.data[source + 3] ?? 255) / 255);
			for (let channel = 0; channel < 3; channel++)
				energy[channel]![target] =
					((map?.data[source + channel] ?? 255) / 255) ** 2.2 * alpha;
		}
	const blurRadius = Math.round(padding / 3);
	for (let channel = 0; channel < 3; channel++)
		for (let pass = 0; pass < 3; pass++) {
			energy[channel] = boxBlurFn(energy[channel]!, width, width, blurRadius, false);
			energy[channel] = boxBlurFn(energy[channel]!, width, width, blurRadius, true);
		}
	const data = new Uint16Array(width * width * 4);
	for (let channel = 0; channel < 3; channel++) {
		const values = energy[channel]!,
			bits = new Uint32Array(values.buffer, values.byteOffset, values.length);
		for (let index = 0; index < values.length; index++)
			data[index * 4 + channel] = halfFn(bits[index]!);
	}
	for (let index = 0; index < width * width; index++) data[index * 4 + 3] = 0x3c00;
	return {
		width,
		height: width,
		data,
	};
};

/** The shared CPU pixel recipe. Game consumes its bytes; it never performs this calculation. */
const seedTransmissionFn = (
	alphaSource: Uint8ClampedArray,
	mask: Uint8ClampedArray,
	depths: Uint8ClampedArray,
	normals: Uint8ClampedArray | undefined,
	density: number,
	normalStrength: number,
) => {
	const transport = new Float32Array(mask.length);
	for (let i = 0; i < mask.length; i += 4) {
		const coverage = (mask[i]! * mask[i + 3]!) / 65025;
		if (coverage === 0 || alphaSource[i + 3]! < 3) continue;
		const depth = 1 - ((255 - depths[i]!) * depths[i + 3]!) / 65025;
		const energy = coverage * Math.exp(-density * depth);
		const hasNormal = normals !== undefined && normals[i + 3]! >= 3;
		const x = hasNormal ? (normals[i]! / 127.5 - 1) * normalStrength : 0;
		const y = hasNormal ? (normals[i + 1]! / 127.5 - 1) * normalStrength : 0;
		const z = hasNormal ? Math.max(0, 1 + (normals[i + 2]! / 127.5 - 2) * normalStrength) : 1;
		const length = Math.hypot(x, y, z);
		transport[i] = length > 0.001 ? (x / length) * energy : 0;
		transport[i + 1] = length > 0.001 ? (y / length) * energy : 0;
		transport[i + 2] = length > 0.001 ? (z / length) * energy : energy;
		transport[i + 3] = energy;
	}
	return transport;
};

/** Bake material-space scattering, independent of the light pose and scene. */
const bakeTransmissionFn = ({
	albedo,
	translucency,
	thickness,
	transmission,
	transmissionNormal,
}: bakeMaterialPixelsFn.Input) => {
	if (translucency === undefined || thickness === undefined || transmission === undefined)
		return undefined;
	const { width, height } = albedo;
	const { density, radius, normalStrength } = transmission;
	const mask = resizeFn(translucency, width, height).data;
	const depths = resizeFn(thickness, width, height).data;
	const normals =
		transmissionNormal === undefined
			? undefined
			: resizeFn(transmissionNormal, width, height).data;
	const transport = seedTransmissionFn(
		albedo.data,
		mask,
		depths,
		normals,
		density,
		normalStrength,
	);
	const data = new Uint8ClampedArray(mask.length);
	const step = Math.round(radius * width);
	for (let y = 0; y < height; y++) {
		for (let x = 0; x < width; x++) {
			const i = (y * width + x) * 4;
			data[i] = data[i + 1] = 128;
			data[i + 3] = 255;
			if (transport[i + 3] === 0) continue;
			let normalX = 2 * transport[i]!;
			let normalY = 2 * transport[i + 1]!;
			let normalZ = 2 * transport[i + 2]!;
			let energy = 2 * transport[i + 3]!;
			let coverage = (2 * mask[i]! * mask[i + 3]!) / 65025;
			if (step > 0)
				for (const [dx, dy] of transmissionOffsets) {
					const nx = x + dx * step;
					const ny = y + dy * step;
					if (nx < 0 || nx >= width || ny < 0 || ny >= height) continue;
					const n = (ny * width + nx) * 4;
					if (transport[n + 3] === 0) continue;
					normalX += transport[n]!;
					normalY += transport[n + 1]!;
					normalZ += transport[n + 2]!;
					energy += transport[n + 3]!;
					coverage += (mask[n]! * mask[n + 3]!) / 65025;
				}
			// Upper-hemisphere octahedral encoding. Keep the final mask at the
			// receiver so filtering cannot spread into the brass or glazed ceramic.
			const l1 = Math.abs(normalX) + Math.abs(normalY) + normalZ;
			if (l1 > 0) {
				data[i] = 127.5 * (1 + normalX / l1);
				data[i + 1] = 127.5 * (1 + normalY / l1);
			}
			data[i + 2] = ((energy / coverage) * (mask[i]! * mask[i + 3]!)) / 255;
		}
	}
	return imageFn(width, height, data);
};

const transmissionOffsets = [
	[
		-1,
		0,
	],
	[
		1,
		0,
	],
	[
		0,
		-1,
	],
	[
		0,
		1,
	],
] as const;

export const bakeMaterialPixelsFn = (input: bakeMaterialPixelsFn.Input) => {
	const albedo = input.albedo;
	let left = albedo.width,
		top = albedo.height,
		right = 0,
		bottom = 0;
	for (let y = 0; y < albedo.height; y++)
		for (let x = 0; x < albedo.width; x++) {
			if (albedo.data[(y * albedo.width + x) * 4 + 3]! < 3) continue;
			left = Math.min(left, x);
			top = Math.min(top, y);
			right = Math.max(right, x + 1);
			bottom = y + 1;
		}
	const maps = [
		input.roughness,
		input.metallic,
		input.specular,
	];
	let surface: ImageData | undefined;
	if (maps.some((image) => image !== undefined)) {
		const width = Math.max(...maps.map((image) => image?.width ?? 0)),
			height = Math.max(...maps.map((image) => image?.height ?? 0));
		const data = new Uint8ClampedArray(width * height * 4).fill(255),
			neutral = [
				0.65,
				0,
				1,
			];
		for (const [channel, source] of maps.entries()) {
			if (source === undefined) continue;
			const image = resizeFn(source, width, height);
			for (let pixel = 0; pixel < data.length; pixel += 4) {
				const alpha = image.data[pixel + 3]! / 255;
				data[pixel + channel] = Math.round(
					image.data[pixel]! * alpha + neutral[channel]! * 255 * (1 - alpha),
				);
			}
		}
		surface = imageFn(width, height, data);
	}
	return {
		alphaBounds:
			right === 0
				? {
						left: 0,
						top: 0,
						right: 1,
						bottom: 1,
					}
				: {
						left: left / albedo.width,
						top: top / albedo.height,
						right: right / albedo.width,
						bottom: bottom / albedo.height,
					},
		transmission: bakeTransmissionFn(input),
		surface,
		masks: masksFn(albedo),
		bloom: bloomFn(albedo, input.emissive, input.emissiveRadius),
		glowBloom: bloomFn(undefined, input.glow, input.glowRadius),
	};
};
