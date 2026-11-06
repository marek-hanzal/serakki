import { Effect } from "effect";

export namespace readCanvasPointFx {
	export interface Props {
		readonly canvas: HTMLCanvasElement;
		readonly width: number;
		readonly height: number;
		readonly clientX: number;
		readonly clientY: number;
	}
}

/** Maps native client coordinates into the borderless canvas before its 2D CSS transforms. */
export const readCanvasPointFx = Effect.fn("readCanvasPointFx")(
	({ canvas, width, height, clientX, clientY }: readCanvasPointFx.Props) =>
		Effect.sync(() => {
			const bounds = canvas.getBoundingClientRect();
			if (bounds.width <= 0 || bounds.height <= 0) return null;
			let matrix: DOMMatrix | null = null;
			for (
				let element: Element | null = canvas;
				element !== null;
				element = element.parentElement
			) {
				const transform = window.getComputedStyle(element).transform;
				if (transform === "" || transform === "none") continue;
				const next = new DOMMatrix(transform);
				if (!next.is2D) return null;
				matrix = matrix === null ? next : next.multiply(matrix);
			}
			if (
				// biome-ignore lint/plugin/review-long-condition: Only a positive axis-aligned transform can use bounding-rectangle coordinates directly.
				matrix === null ||
				(matrix.b === 0 && matrix.c === 0 && matrix.a > 0 && matrix.d > 0)
			) {
				return {
					x: ((clientX - bounds.left) * width) / bounds.width,
					y: ((clientY - bounds.top) * height) / bounds.height,
				};
			}
			const canvasWidth = canvas.clientWidth;
			const canvasHeight = canvas.clientHeight;
			const determinant = matrix.a * matrix.d - matrix.b * matrix.c;
			if (canvasWidth <= 0 || canvasHeight <= 0 || determinant === 0) return null;
			// An affine image of a rectangle is centered on its axis-aligned bounds. Using
			// that live center absorbs layout, scroll, translation and arbitrary transform origins.
			const x = clientX - bounds.left - bounds.width / 2;
			const y = clientY - bounds.top - bounds.height / 2;
			return {
				x:
					(((matrix.d * x - matrix.c * y) / determinant + canvasWidth / 2) * width) /
					canvasWidth,
				y:
					(((matrix.a * y - matrix.b * x) / determinant + canvasHeight / 2) * height) /
					canvasHeight,
			};
		}),
);
