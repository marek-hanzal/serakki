// @vitest-environment jsdom
import { expect, it } from "vitest";

import { readMainLayoutFn } from "~/game-scene/fn/readMainLayoutFn";
import { keyFn, mountFn } from "~test/game-scene/fx/createBoardCameraFx.test/fixture";

const mainLayout = readMainLayoutFn({
	boardHeight: 3,
	boardWidth: 4,
});

it("sets a Board-relative absolute view and fits while preserving the held Item and rejecting invalid framing atomically", () => {
	const mounted = mountFn([
		mainLayout,
	]);
	const fitted = {
		x: mounted.stage.x,
		y: mounted.stage.y,
		scale: mounted.stage.scale,
	};
	mounted.pointerFn("pointerdown", 520, 440, 0, 1);
	mounted.pointerFn("pointermove", 540, 440, 0, 1);
	mounted.inputFn({
		kind: "move",
		x: 0.5,
		zoom: 0.5,
	});
	mounted.inputFn({
		kind: "pose",
		x: 0.7,
		y: 0.3,
		zoom: 0.8,
	});
	expect(mounted.edgeFrames.size).toBe(0);
	const center = mounted.unprojectFn({
		x: 500,
		y: 400,
	});
	expect(center.x).toBeCloseTo(mainLayout.x + mainLayout.width * 0.7);
	expect(center.y).toBeCloseTo(mainLayout.y + mainLayout.height * 0.3);
	expect(mounted.stage.scale).toBe(0.8);
	expect(mounted.refreshPointerFn).toHaveBeenLastCalledWith({
		pointerId: 1,
		x: 520,
		y: 400,
	});
	const posed = {
		x: mounted.stage.x,
		y: mounted.stage.y,
		scale: mounted.stage.scale,
	};
	mounted.inputFn({
		kind: "pose",
		x: 0.9,
		y: 0.9,
		zoom: 99,
	});
	expect({
		x: mounted.stage.x,
		y: mounted.stage.y,
		scale: mounted.stage.scale,
	}).toEqual(posed);
	keyFn("keydown", "w");
	mounted.inputFn({
		kind: "pose",
		x: 0.1,
		y: 0.1,
		zoom: 1,
	});
	mounted.inputFn({
		kind: "fit",
	});
	expect({
		x: mounted.stage.x,
		y: mounted.stage.y,
		scale: mounted.stage.scale,
	}).toEqual(posed);
	keyFn("keyup", "w");
	mounted.inputFn({
		kind: "fit",
	});
	expect({
		x: mounted.stage.x,
		y: mounted.stage.y,
		scale: mounted.stage.scale,
	}).toEqual(fitted);
	expect(mounted.edgeFrames.size).toBe(0);
	expect(mounted.cancelFn).not.toHaveBeenCalled();
	mounted.screen.width = 1200;
	mounted.screen.height = 900;
	mounted.resizeFn();
	mounted.inputFn({
		kind: "pose",
		x: 0.7,
		y: 0.3,
		zoom: 0.8,
	});
	const resizedCenter = mounted.unprojectFn({
		x: 600,
		y: 450,
	});
	expect(resizedCenter.x).toBeCloseTo(center.x);
	expect(resizedCenter.y).toBeCloseTo(center.y);
});
