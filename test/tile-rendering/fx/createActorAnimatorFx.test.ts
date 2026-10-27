import { Effect } from "effect";
import { describe, expect, it, vi } from "vitest";

import { createActorAnimatorFx } from "~/tile-rendering/fx/createActorAnimatorFx";
import { AnimationDriver } from "~/tile-rendering/service/AnimationDriver";
import { DemandFrameLoop } from "~/tile-rendering/service/DemandFrameLoop";
import {
	createDragActor,
	createItem,
} from "~test/tile-interaction/fx/MainDragController.test/actors";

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

const createActor = (id = "runtime:actor", instanceId = `instance:${id}`) => {
	const actor = createDragActor(createItem(id, 0));
	actor.container.alpha = 0.82;
	actor.container.scale.set(0.75);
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
	it("reverses assistance from the visible opacity independently of lifecycle fades", () => {
		const actor = createActor();
		const { animator, tweens } = createAnimator();
		Effect.runSync(
			animator.animateFx({
				actor,
				channel: "assistance-opacity",
				durationMs: 180,
				toAlpha: 0.5,
			}),
		);
		tweens[0]?.update(0.4);
		expect(actor.lifecycleLayer.alpha).toBeCloseTo(0.8);
		Effect.runSync(
			animator.animateFx({
				actor,
				channel: "lifecycle-opacity",
				durationMs: 220,
				toAlpha: 0,
			}),
		);
		tweens[1]?.update(0.5);
		expect(actor.container.alpha).toBeCloseTo(0.41);
		Effect.runSync(
			animator.animateFx({
				actor,
				channel: "assistance-opacity",
				durationMs: 180,
				toAlpha: 1,
			}),
		);
		expect(tweens[0]?.stop).toHaveBeenCalledOnce();
		expect(tweens[1]?.stop).not.toHaveBeenCalled();
		tweens[2]?.update(0);
		expect(actor.lifecycleLayer.alpha).toBeCloseTo(0.8);
		tweens[2]?.update(0.5);
		expect(actor.lifecycleLayer.alpha).toBeCloseTo(0.9);
		tweens[2]?.update(1);
		expect(actor.lifecycleLayer.alpha).toBe(1);
		expect(actor.container.alpha).toBeCloseTo(0.41);
	});

	it("settles cancellation separately from natural completion", () => {
		const actor = createActor();
		const { animator, tweens } = createAnimator();
		const canceled = vi.fn();
		const completed = vi.fn();

		expect(Effect.runSync(animator.isChannelActiveFx(actor, "lifecycle-opacity"))).toBe(false);
		Effect.runSync(
			animator.animateFx({
				actor,
				channel: "lifecycle-opacity",
				durationMs: 220,
				onCancelFn: canceled,
				onCompleteFn: completed,
				toAlpha: 0,
			}),
		);
		expect(Effect.runSync(animator.isChannelActiveFx(actor, "lifecycle-opacity"))).toBe(true);
		tweens[0]?.complete();

		expect(completed).toHaveBeenCalledOnce();
		expect(canceled).not.toHaveBeenCalled();
		expect(Effect.runSync(animator.isChannelActiveFx(actor, "lifecycle-opacity"))).toBe(false);
		Effect.runSync(animator.cancelActorFx(actor));
		expect(canceled).not.toHaveBeenCalled();
	});

	it("setFx cancels only its physical channel and applies the write", () => {
		const actor = createActor();
		const { animator, tweens } = createAnimator();

		Effect.runSync(
			animator.animateFx({
				actor,
				channel: "lifecycle-opacity",
				durationMs: 520,
				ownerKey: "entry",
				toAlpha: 1,
			}),
		);
		Effect.runSync(
			animator.animateFx({
				actor,
				channel: "pose",
				durationMs: 520,
				ownerKey: "travel",
				toX: 100,
				toY: 200,
			}),
		);

		Effect.runSync(
			animator.setFx({
				actor,
				alpha: 0.25,
				channel: "lifecycle-opacity",
			}),
		);

		expect(tweens[0]?.stop).toHaveBeenCalledOnce();
		expect(tweens[1]?.stop).not.toHaveBeenCalled();
		expect(actor.container.alpha).toBe(0.25);
	});

	it("cancelActorFx stops every channel owned by the exact actor only", () => {
		const firstActor = createActor("runtime:first");
		const secondActor = createActor("runtime:second");
		const { animator, tweens } = createAnimator();

		for (const [actor, channel, ownerKey] of [
			[
				firstActor,
				"pose",
				"first:pose",
			],
			[
				firstActor,
				"lifecycle-opacity",
				"first:alpha",
			],
			[
				secondActor,
				"pose",
				"second:pose",
			],
		] as const) {
			Effect.runSync(
				channel === "pose"
					? animator.animateFx({
							actor,
							channel,
							durationMs: 300,
							ownerKey,
							toX: 100,
							toY: 200,
						})
					: animator.animateFx({
							actor,
							channel,
							durationMs: 300,
							ownerKey,
							toAlpha: 0,
						}),
			);
		}

		Effect.runSync(animator.cancelActorFx(firstActor));

		expect(tweens[0]?.stop).toHaveBeenCalledOnce();
		expect(tweens[1]?.stop).toHaveBeenCalledOnce();
		expect(tweens[2]?.stop).not.toHaveBeenCalled();
	});

	it("does not let a replacement instance cancel the exiting instance with the same item id", () => {
		const exiting = createActor("runtime:same", "instance:exiting");
		const replacement = createActor("runtime:same", "instance:replacement");
		const { animator, tweens } = createAnimator();

		Effect.runSync(
			animator.animateFx({
				actor: exiting,
				channel: "lifecycle-opacity",
				durationMs: 220,
				ownerKey: `actor-alpha:${exiting.instanceId}`,
				toAlpha: 0,
			}),
		);
		Effect.runSync(
			animator.animateFx({
				actor: replacement,
				channel: "lifecycle-opacity",
				durationMs: 520,
				ownerKey: `actor-alpha:${replacement.instanceId}`,
				toAlpha: 1,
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
					actor.container.destroyed = true;
					Object.defineProperty(actor.container, "x", {
						get: () => {
							throw new Error("destroyed transform was read");
						},
					});
				},
				ownerKey: "delivery:arrival",
				toX: 100,
				toY: 200,
			}),
		);

		expect(() =>
			Effect.runSync(
				animator.animateFx({
					actor,
					channel: "pose",
					durationMs: 300,
					ownerKey: "delivery:return",
					toX: 10,
					toY: 20,
				}),
			),
		).not.toThrow();
		expect(tweens[0]?.stop).toHaveBeenCalledOnce();
		expect(tweens).toHaveLength(1);
	});

	it("attempts every active channel stop when close fails", () => {
		const secondActor = createActor("runtime:second");
		const thirdActor = createActor("runtime:third");
		const { animator, tweens } = createAnimator();
		Effect.runSync(
			animator.animateFx({
				actor: secondActor,
				channel: "lifecycle-opacity",
				durationMs: 300,
				ownerKey: "second-actor-opacity",
				toAlpha: 0.6,
			}),
		);
		Effect.runSync(
			animator.animateFx({
				actor: thirdActor,
				channel: "pose",
				durationMs: 300,
				ownerKey: "third-actor-pose",
				toX: 50,
				toY: 60,
			}),
		);

		tweens[0]?.stop.mockImplementationOnce(() => {
			throw new Error("stop failed");
		});
		expect(() => Effect.runSync(animator.closeFx)).toThrow();
		expect(tweens[0]?.stop).toHaveBeenCalledOnce();
		expect(tweens[1]?.stop).toHaveBeenCalledOnce();
	});
});
