import { expect, it } from "vitest";
import { readMovePathFn } from "~/item-move/fn/readMovePathFn";
import { compileSpaceTopologyFn } from "~/space/fn/compileSpaceTopologyFn";
import type { SpaceGeometry } from "~/space/type/SpaceGeometry";

const prepareGeometryFn = (geometry: SpaceGeometry): SpaceGeometry.Prepared => ({
	...geometry,
	topology: compileSpaceTopologyFn(geometry),
});

it("routes around a maze to the nearest reachable target with stable equal-distance ties", () => {
	const targets = [
		{
			itemId: 1,
			position: {
				x: 6,
				y: 6,
			},
		},
		{
			itemId: 2,
			position: {
				x: 2,
				y: 4,
			},
		},
		{
			itemId: 3,
			position: {
				x: 6,
				y: 2,
			},
		},
	];
	const result = readMovePathFn({
		geometry: prepareGeometryFn({
			width: 7,
			height: 9,
			mask: [
				{
					x: 1,
					y: 3,
				},
				{
					x: 2,
					y: 3,
				},
				{
					x: 3,
					y: 3,
				},
				{
					x: 1,
					y: 4,
				},
				{
					x: 3,
					y: 4,
				},
				{
					x: 1,
					y: 5,
				},
				{
					x: 2,
					y: 5,
				},
				{
					x: 3,
					y: 5,
				},
			],
		}),
		origin: {
			x: 0,
			y: 4,
		},
		claims: targets.map(({ position }) => position),
		goal: {
			type: "nearest",
			targets,
		},
	});
	// The tied routes leave the origin on opposite sides of the mask.
	expect(result).toMatchObject({
		type: "target",
		step: {
			position: {
				x: 0,
				y: 3,
			},
			contactItemId: undefined,
		},
	});
});

it("cannot cut a corner through claims or a mask hole, and takes the open orthogonal route", () => {
	const target = {
		itemId: 1,
		position: {
			x: 1,
			y: 1,
		},
	};
	const props = {
		geometry: prepareGeometryFn({
			width: 2,
			height: 2,
			mask: [
				{
					x: 0,
					y: 1,
				},
			],
		}),
		origin: {
			x: 0,
			y: 0,
		},
		goal: {
			type: "nearest",
			targets: [
				target,
			],
		},
	} satisfies Omit<readMovePathFn.Props, "claims">;
	expect(
		readMovePathFn({
			...props,
			claims: [
				target.position,
				{
					x: 1,
					y: 0,
				},
			],
		}),
	).toMatchObject({
		type: "blocked",
	});
	const claims = [
		target.position,
	];
	const first = readMovePathFn({
		...props,
		claims,
	});
	expect(first).toMatchObject({
		type: "target",
		step: {
			position: {
				x: 1,
				y: 0,
			},
			contactItemId: undefined,
		},
	});
	if (first.type !== "target") throw new Error("Expected an orthogonal first step.");
	expect(
		readMovePathFn({
			...props,
			origin: first.step.position,
			claims,
		}),
	).toMatchObject({
		type: "target",
		step: {
			position: target.position,
			contactItemId: target.itemId,
		},
	});
});
