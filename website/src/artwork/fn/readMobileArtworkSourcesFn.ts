import { websitePlayground } from "../../playground/config/websitePlayground";

const imageRenditions = new Map(
	websitePlayground.resources.flatMap((resource) =>
		resource.renditions.map(
			(rendition) =>
				[
					rendition.url,
					resource.renditions,
				] as const,
		),
	),
);

/** Display and offscreen decoding select from the same published mobile renditions. */
export function readMobileArtworkSourcesFn(source: string) {
	const renditions = imageRenditions.get(source);
	const desktop = renditions?.find((rendition) => rendition.url === source);
	if (renditions === undefined || desktop === undefined)
		return {
			src: source,
			srcSet: undefined,
		};
	const maximumWidth = Math.min(desktop.width, 640);
	const candidates = renditions.filter((rendition) => rendition.width <= maximumWidth);
	const maximum = candidates.find((rendition) => rendition.width === maximumWidth);
	return {
		src: maximum?.url ?? source,
		srcSet: candidates.map((rendition) => `${rendition.url} ${rendition.width}w`).join(", "),
	};
}
