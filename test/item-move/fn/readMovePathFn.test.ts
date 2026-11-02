import { expect, it } from "vitest";
import { readMovePathFn } from "~/item-move/fn/readMovePathFn";

it("routes around a maze to the nearest reachable target with stable equal-distance ties", () => {
	const targets = [
		{
			itemId: "lower",
			position: {
				x: 6,
				y: 6,
			},
		},
		{
			itemId: "sealed",
			position: {
				x: 2,
				y: 4,
			},
		},
		{
			itemId: "upper",
			position: {
				x: 6,
				y: 2,
			},
		},
	];
	const result = readMovePathFn({
		geometry: {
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
		},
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
	expect(result).toMatchObject({
		type: "target",
		targetItemId: "upper",
		distance: 8,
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
		itemId: "target",
		position: {
			x: 1,
			y: 1,
		},
	};
	const props = {
		geometry: {
			width: 2,
			height: 2,
			mask: [
				{
					x: 0,
					y: 1,
				},
			],
		},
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
	expect(
		readMovePathFn({
			...props,
			claims: [
				target.position,
			],
		}),
	).toMatchObject({
		type: "target",
		targetItemId: "target",
		distance: 2,
		step: {
			position: {
				x: 1,
				y: 0,
			},
			contactItemId: undefined,
		},
	});
});
