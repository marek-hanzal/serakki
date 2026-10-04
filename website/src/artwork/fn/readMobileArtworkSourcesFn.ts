import { websiteMobileImageWidths } from "../config/websiteImageWidths";

/** Display and offscreen decoding select from the same published mobile renditions. */
export function readMobileArtworkSourcesFn(source: string) {
	const image = /^\/media\/images\/(.+)-(\d+)\.avif$/.exec(source);
	if (image === null)
		return {
			src: source,
			srcSet: undefined,
		};
	const maximumWidth = Math.min(Number(image[2]), 640);
	const widths: number[] = websiteMobileImageWidths.filter((width) => width < maximumWidth);
	widths.push(maximumWidth);
	const readSourceFn = (width: number) => `/media/images/${image[1]}-${width}.avif`;
	return {
		src: readSourceFn(maximumWidth),
		srcSet: widths.map((width) => `${readSourceFn(width)} ${width}w`).join(", "),
	};
}
