import { Effect } from "effect";
import { describe, expect, it, vi } from "vitest";
import { createActorAnimatorFx } from "~/tile-rendering/fx/createActorAnimatorFx";
import { AnimationDriver } from "~/tile-rendering/service/AnimationDriver";
import { DemandFrameLoop } from "~/tile-rendering/service/DemandFrameLoop";
import {
	createDragActor,
	createItem,
} from "~test/tile-interaction/fx/MainDragController.test/actors";
const ActorIds = {
	actor: 10071,
	same: 10072,
};

type TweenProps = Parameters<AnimationDriver["startTweenFx"]>[0];

interface TestTween {
	readonly complete: () => void;
	readonly props: TweenProps;
	readonly stop: ReturnType<typeof vi.fn>;
	readonly update: (progress: number) => void;
}

const createAnimationDriver = () => {
	const tweens: TestTween[] = [];
	const animationDriver = {
		closeFx: Effect.void,
		createSpringFx: () =>
			Effect.succeed({
				closeFx: Effect.void,
				setTargetFx: () => Effect.void,
			} satisfies AnimationDriver.Spring),
		startTweenFx: (props) =>
			Effect.sync(() => {
				let active = true;
				const stop = vi.fn(() => {
					active = false;
				});
				tweens.push({
					complete: () => {
						if (!active) return;
						active = false;
						props.onCompleteFn?.();
					},
					props,
					stop,
					update: (progress) => {
						if (active) props.onUpdateFn(progress);
					},
				});
				return {
					stopFx: Effect.sync(stop),
				};
			}),
	} satisfies AnimationDriver;
	return {
		animationDriver,
		tweens,
	};
};

const createFrames = () => {
	const invalidate = vi.fn();
	return {
		frames: {
			addBeforeRenderListenerFx: () => Effect.succeed(() => {}),
			closeFx: Effect.void,
			prepareFx: Effect.void,
			flushFx: Effect.void,
			invalidateFx: Effect.sync(invalidate),
			scheduleAfterRenderFx: (work) =>
				Effect.sync(() => {
					work();
					return () => {};
				}),
			scheduleFx: (work) =>
				Effect.sync(() => {
					work();
					return () => {};
				}),
			reportCriticalFailureFn: vi.fn(),
		} satisfies DemandFrameLoop,
		invalidate,
	};
};

const createActor = (id = ActorIds.actor, instanceId = `instance:${id}`) => {
	const actor = createDragActor(createItem(id, 0));
	actor.opacity = 0.82;
	actor.container.scale.setScalar(0.75);
	return {
		...actor,
		instanceId,
	};
};

const createAnimator = () => {
	const { animationDriver, tweens } = createAnimationDriver();
	const { frames, invalidate } = createFrames();
	return {
		animator: Effect.runSync(
			createActorAnimatorFx().pipe(
				Effect.provideService(AnimationDriver, animationDriver),
				Effect.provideService(DemandFrameLoop, frames),
			),
		),
		invalidate,
		tweens,
	};
};

describe("actor animator", () => {
	it("does not let a replacement instance cancel the exiting instance with the same item id", () => {
		const exiting = createActor(ActorIds.same, "instance:exiting");
		const replacement = createActor(ActorIds.same, "instance:replacement");
		const { animator, tweens } = createAnimator();

		Effect.runSync(
			animator.animateFx({
				actor: exiting,
				channel: "assistance-opacity",
				durationMs: 180,
				toAlpha: 0.5,
			}),
		);
		Effect.runSync(
			animator.animateFx({
				actor: replacement,
				channel: "assistance-opacity",
				durationMs: 180,
				toAlpha: 0.5,
			}),
		);
		expect(tweens[0]?.stop).not.toHaveBeenCalled();
		expect(tweens[1]?.stop).not.toHaveBeenCalled();
	});

	it("does not read or animate an actor destroyed by the superseded animation cancellation", () => {
		const actor = createActor();
		const { animator, tweens } = createAnimator();

		Effect.runSync(
			animator.animateFx({
				actor,
				channel: "pose",
				durationMs: 300,
				onCancelFn: () => {
					actor.closed = true;
					Object.defineProperty(actor.container.position, "z", {
						get: () => {
							throw new Error("destroyed transform was read");
						},
					});
				},
				ownerKey: "delivery:arrival",
				readPoseFn: () => ({
					scale: 0.75,
					x: 100,
					y: 200,
				}),
			}),
		);

		expect(() =>
			Effect.runSync(
				animator.animateFx({
					actor,
					channel: "pose",
					durationMs: 300,
					ownerKey: "delivery:return",
					readPoseFn: () => ({
						scale: 0.75,
						x: 10,
						y: 20,
					}),
				}),
			),
		).not.toThrow();
		expect(tweens[0]?.stop).toHaveBeenCalledOnce();
		expect(tweens).toHaveLength(1);
	});
});
