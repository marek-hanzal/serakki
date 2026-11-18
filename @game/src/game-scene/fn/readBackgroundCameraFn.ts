/** Affine quarter-depth projection: every screen pan/zoom displacement is one quarter of the Board's. */
export const readBackgroundCameraFn = ({
	x,
	y,
	zoom,
	width,
	height,
}: {
	readonly x: number;
	readonly y: number;
	readonly zoom: number;
	readonly width: number;
	readonly height: number;
}) => ({
	x: width / 2 + (x - width / 2) * 0.25,
	y: height / 2 + (y - height / 2) * 0.25,
	zoom: 0.75 + zoom * 0.25,
});
