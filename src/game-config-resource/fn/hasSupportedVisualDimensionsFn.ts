import { VisualResourceLimits } from "~/game-config-resource/constant/VisualResourceLimits";

interface VisualDimensions {
	readonly width?: number;
	readonly height?: number;
}

/** Admits decoded visual resource dimensions before callers apply resource-specific shape rules. */
export const hasSupportedVisualDimensionsFn = <T extends VisualDimensions>(
	dimensions: T,
): dimensions is T & Required<VisualDimensions> => {
	const { width, height } = dimensions;
	if (width === undefined || height === undefined) return false;
	if (width < 1 || height < 1) return false;
	if (width > VisualResourceLimits.maxDimension || height > VisualResourceLimits.maxDimension)
		return false;
	return width * height <= VisualResourceLimits.maxPixels;
};
