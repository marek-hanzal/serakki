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
					write.actor.container.position.set(write.x, write.y);
					if (write.scale !== undefined) write.actor.container.scale.set(write.scale);
				}
				if (write.channel === "grab-offset") {
					write.actor.container.pivot.set(write.pivotX, write.pivotY);
				}
			}),
	} satisfies ActorAnimator;
	const motion = Effect.runSync(
		createCursorGrabMotionFx().pipe(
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
	};
};

describe("cursor grab motion", () => {
	it("restarts and closes its exact spring pair", () => {
		const { actor, motion, springs } = createFixture();
		Effect.runSync(
			motion.startFx(actor, {
				x: 20,
				y: 30,
			}),
		);
		Effect.runSync(
			motion.startFx(actor, {
				x: 30,
				y: 40,
			}),
		);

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
