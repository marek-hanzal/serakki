// @vitest-environment jsdom

import { Effect } from "effect";
import { Matrix } from "pixi.js";
import { afterEach, describe, expect, it, vi } from "vitest";

import { readCanvasPointFx } from "~/tile-rendering/fx/readCanvasPointFx";

// jsdom does not implement DOMMatrix or transformed layout; Pixi supplies the
// affine matrix primitive and each fixture supplies observed browser geometry.
class TestDOMMatrix extends Matrix {
	readonly is2D = true;
	constructor(transform: string) {
		const [a = 1, b = 0, c = 0, d = 1, tx = 0, ty = 0] = transform
			.slice(7, -1)
			.split(",")
			.map(Number);
		super(a, b, c, d, tx, ty);
	}
	multiply(other: Matrix) {
		return this.clone().append(other);
	}
}

afterEach(() => {
	document.body.replaceChildren();
});

const mountFn = (width = 600, height = 400) => {
	vi.stubGlobal("DOMMatrix", TestDOMMatrix);
	const outer = document.createElement("div");
	const inner = document.createElement("div");
	const canvas = document.createElement("canvas");
	outer.append(inner);
	inner.append(canvas);
	document.body.append(outer);
	Object.defineProperties(canvas, {
		clientWidth: {
			value: width,
		},
		clientHeight: {
			value: height,
		},
	});
	return {
		outer,
		inner,
		canvas,
	};
};

describe("Native canvas pointer mapping", () => {
	it("undoes nested rotation and nonuniform scale before hit testing a rendered cell", () => {
		const { outer, inner, canvas } = mountFn();
		// Parent rotation follows child scale, matching CSS transform composition.
		outer.style.transform = "matrix(0, 1, -1, 0, 97, -45)";
		outer.style.transformOrigin = "0 0";
		inner.style.transform = "matrix(2, 0, 0, 0.5, -11, 32)";
		vi.spyOn(canvas, "getBoundingClientRect").mockReturnValue(
			new DOMRect(300, -100, 200, 1200),
		);
		const point = Effect.runSync(
			readCanvasPointFx({
				canvas,
				width: 1200,
				height: 800,
				clientX: 450,
				clientY: 200,
			}),
		);
		expect(point?.x).toBeCloseTo(300);
		expect(point?.y).toBeCloseTo(200);
	});

	it("reads live scroll and transforms when a previously seen canvas is moved", () => {
		const { outer, canvas } = mountFn();
		outer.style.transform = "matrix(0, -1, 1, 0, 0, 0)";
		const bounds = vi
			.spyOn(canvas, "getBoundingClientRect")
			.mockReturnValue(new DOMRect(50, 200, 400, 600));
		const readFn = (clientY: number) =>
			Effect.runSync(
				readCanvasPointFx({
					canvas,
					width: 600,
					height: 400,
					clientX: 150,
					clientY,
				}),
			);
		expect(readFn(650)).toEqual({
			x: 150,
			y: 100,
		});
		bounds.mockReturnValue(new DOMRect(50, -500, 400, 600));
		expect(readFn(-50)).toEqual({
			x: 150,
			y: 100,
		});
		outer.style.transform = "none";
		bounds.mockReturnValue(new DOMRect(50, -500, 600, 400));
		expect(readFn(-200)).toEqual({
			x: 100,
			y: 300,
		});
	});

	it("preserves ordinary CSS sizing and canvas resolution without a rotated ancestor", () => {
		const { canvas } = mountFn();
		vi.spyOn(canvas, "getBoundingClientRect").mockReturnValue(new DOMRect(20, 40, 300, 200));
		expect(
			Effect.runSync(
				readCanvasPointFx({
					canvas,
					width: 600,
					height: 400,
					clientX: 170,
					clientY: 90,
				}),
			),
		).toEqual({
			x: 300,
			y: 100,
		});
	});

	it("rejects a collapsed canvas instead of producing a gameplay target", () => {
		const { outer, canvas } = mountFn();
		const bounds = vi.spyOn(canvas, "getBoundingClientRect").mockReturnValue(new DOMRect());
		const readFn = () =>
			Effect.runSync(
				readCanvasPointFx({
					canvas,
					width: 600,
					height: 400,
					clientX: 100,
					clientY: 100,
				}),
			);
		expect(readFn()).toBeNull();
		outer.style.transform = "matrix(1, 1, 1, 1, 0, 0)";
		bounds.mockReturnValue(new DOMRect(20, 40, 1000, 1000));
		expect(readFn()).toBeNull();
	});
});
