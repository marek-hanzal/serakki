import { Effect } from "effect";
import { describe, expect, it, vi } from "vitest";

import { createCursorGrabMotionFx } from "~/tile-interaction/fx/createCursorGrabMotionFx";
import { ActorAnimator } from "~/tile-rendering/service/ActorAnimator";
import { AnimationDriver } from "~/tile-rendering/service/AnimationDriver";
import { createDragActor, item } from "~test/tile-interaction/fx/MainDragController.test/actors";

type SpringProps = Parameters<AnimationDriver["createSpringFx"]>[0];

const createFixture = (failSpringAt: number | null = null) => {
	const springs: Array<{
		readonly close: ReturnType<typeof vi.fn>;
		readonly props: SpringProps;
		readonly setTarget: ReturnType<typeof vi.fn>;
	}> = [];
	let springCount = 0;
	const animationDriver = {
		closeFx: Effect.void,
		createSpringFx: (props) =>
			Effect.sync(() => {
				springCount += 1;
				if (springCount === failSpringAt) throw new Error("spring failed");
				const close = vi.fn();
				const setTarget = vi.fn();
				springs.push({
					close,
					props,
					setTarget,
				});
				return {
					closeFx: Effect.sync(close),
					setTargetFx: (value) => Effect.sync(() => setTarget(value)),
				} satisfies AnimationDriver.Spring;
			}),
		startTweenFx: () =>
			Effect.succeed({
				stopFx: Effect.void,
			}),
	} satisfies AnimationDriver;
	const presentationWrites: ActorAnimator.Write[] = [];
	const animator = {
		animateFx: () => Effect.void,
		cancelActorFx: () => Effect.void,
		cancelChannelFx: () => Effect.void,
		cancelFx: () => Effect.void,
		closeFx: Effect.void,
		isChannelActiveFx: () => Effect.succeed(false),
		setFx: (write) =>
			Effect.sync(() => {
				presentationWrites.push(write);
				if (write.channel === "pose") {
					write.actor.container.position.set(write.x, write.y, 0);
					if (write.scale !== undefined)
						write.actor.container.scale.setScalar(write.scale);
				}
				if (write.channel === "grab-offset") {
					write.actor.grabOffset.set(write.pivotX, write.pivotY);
				}
			}),
	} satisfies ActorAnimator;
	const view = {
		x: 120,
		y: -80,
		scale: 0.5,
	};
	const motion = Effect.runSync(
		createCursorGrabMotionFx({
			application: {
				view,
				unprojectFn: ({ x, y }) => {
					const horizontal = (x - view.x) / view.scale;
					const vertical = (y - view.y) / view.scale;
					return {
						x: horizontal * Math.SQRT1_2 + vertical * Math.SQRT2,
						y: -horizontal * Math.SQRT1_2 + vertical * Math.SQRT2,
					};
				},
			},
		}).pipe(
			Effect.provideService(AnimationDriver, animationDriver),
			Effect.provideService(ActorAnimator, animator),
		),
	);
	const actor = createDragActor(item);
	return {
		actor,
		motion,
		presentationWrites,
		springs,
		view,
	};
};

describe("cursor grab motion", () => {
	it("centers visible artwork while restarting and closing its exact spring pair", () => {
		const { actor, motion, springs, view } = createFixture();
		actor.container.scale.setScalar(2);
		actor.hoverLayer.scale.setScalar(1.08);
		actor.currentVisual.artworkLayout = {
			inset: 0,
			size: 64,
			x: -8,
			y: -12,
			visibleWidth: 40,
			visibleHeight: 48,
		};
		Effect.runSync(
			motion.startFx(actor, {
				x: 20,
				y: 30,
			}),
		);
		const center = 80 * (2 / 3) - 24 * Math.SQRT2;
		expect(springs[0]?.setTarget.mock.lastCall?.[0]).toBeCloseTo(center - 5);
		expect(springs[1]?.setTarget.mock.lastCall?.[0]).toBeCloseTo(center - 5);
		view.x = -250;
		view.y = 315;
		view.scale = 1.3;
		Effect.runSync(
			motion.startFx(actor, {
				x: 30,
				y: 40,
			}),
		);
		expect(springs[2]?.setTarget.mock.lastCall?.[0]).toBeCloseTo(center - 10);
		expect(springs[3]?.setTarget.mock.lastCall?.[0]).toBeCloseTo(center - 10);

		expect(springs).toHaveLength(4);
		expect(springs[0]?.close).toHaveBeenCalledOnce();
		expect(springs[1]?.close).toHaveBeenCalledOnce();
		Effect.runSync(motion.closeFx);
		Effect.runSync(motion.closeFx);
		expect(springs[2]?.close).toHaveBeenCalledOnce();
		expect(springs[3]?.close).toHaveBeenCalledOnce();
		Effect.runSync(
			motion.startFx(actor, {
				x: 40,
				y: 50,
			}),
		);
		expect(springs).toHaveLength(4);
	});

	it("rolls back the first axis when the second spring fails", () => {
		const { actor, motion, springs } = createFixture(2);

		expect(() =>
			Effect.runSync(
				motion.startFx(actor, {
					x: 20,
					y: 30,
				}),
			),
		).toThrow();
		expect(springs).toHaveLength(1);
		expect(springs[0]?.close).toHaveBeenCalledOnce();
	});
});
