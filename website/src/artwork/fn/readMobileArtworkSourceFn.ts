/** Page images share their UID and use the smaller of their desktop width or the mobile cap. */
export const readMobileArtworkSourceFn = (source: string): string => {
	const image = /^\/media\/images\/(.+)-(\d+)\.avif$/.exec(source);
	return image === null
		? source
		: `/media/images/${image[1]}-${Math.min(Number(image[2]), 640)}.avif`;
};
