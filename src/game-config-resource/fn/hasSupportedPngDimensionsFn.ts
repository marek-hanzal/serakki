import { PngResourceLimits } from "~/game-config-resource/constant/PngResourceLimits";

interface PngDimensions {
	readonly width?: number;
	readonly height?: number;
}

/** Admits decoded PNG dimensions before callers apply resource-specific shape rules. */
export const hasSupportedPngDimensionsFn = <T extends PngDimensions>(
	dimensions: T,
): dimensions is T & Required<PngDimensions> => {
	const { width, height } = dimensions;
	if (width === undefined || height === undefined) return false;
	if (width < 1 || height < 1) return false;
	if (width > PngResourceLimits.maxDimension || height > PngResourceLimits.maxDimension)
		return false;
	return width * height <= PngResourceLimits.maxPixels;
};
