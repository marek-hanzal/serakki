interface ReadBoardEdgePanProps {
	readonly width: number;
	readonly height: number;
	readonly x: number;
	readonly y: number;
	readonly pointerX: number;
	readonly pointerY: number;
	readonly deltaMs: number;
}

const edgeThreshold = 60;
const maximumSpeed = 1200;

const readAxisFn = (
	position: number,
	pointer: number,
	viewportSize: number,
	deltaMs: number,
): number => {
	const threshold = Math.min(edgeThreshold, viewportSize / 2);
	let direction = 0;
	if (pointer < threshold) direction = 1 - pointer / threshold;
	else if (pointer > viewportSize - threshold)
		direction = -(1 - (viewportSize - pointer) / threshold);
	const movement = (direction * maximumSpeed * deltaMs) / 1000;
	return position + movement;
};

/** Produces edge intent; the camera applies the same Board limits as keyboard and right drag. */
export const readBoardEdgePanFn = ({
	width,
	height,
	x,
	y,
	pointerX,
	pointerY,
	deltaMs,
}: ReadBoardEdgePanProps): {
	readonly x: number;
	readonly y: number;
} => {
	const invalidFrame = width <= 0 || height <= 0 || deltaMs <= 0;
	const pointerOutsideViewport =
		pointerX < 0 || pointerY < 0 || pointerX > width || pointerY > height;
	if (invalidFrame || pointerOutsideViewport) {
		return {
			x,
			y,
		};
	}
	return {
		x: readAxisFn(x, pointerX, width, deltaMs),
		y: readAxisFn(y, pointerY, height, deltaMs),
	};
};
