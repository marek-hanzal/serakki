import { Effect } from "effect";
import { Mesh, MeshBasicNodeMaterial } from "three/webgpu";
import { describe, expect, it, vi } from "vitest";

import { createDropFeedbackFx } from "~/game-scene/fx/createDropFeedbackFx";
import { readMainLayoutFn } from "~/game-scene/fn/readMainLayoutFn";
import { AnimationDriver } from "~/tile-rendering/service/AnimationDriver";

describe("Board drop feedback retirement", () => {
	it("clears the outgoing marker without letting its callbacks claim the next Board marker", () => {
		const tweens: Parameters<AnimationDriver["startTweenFx"]>[0][] = [];
		const stop = vi.fn();
		const feedback = Effect.runSync(
			createDropFeedbackFx({
				label: "drop",
			}).pipe(
				Effect.provideService(AnimationDriver, {
					createSpringFx: () => Effect.die("Unexpected spring."),
					startTweenFx: (props) =>
						Effect.sync(() => {
							tweens.push(props);
							return {
								stopFx: Effect.sync(stop),
							};
						}),
					closeFx: Effect.void,
				}),
			),
		);
		const marker = {
			color: 1,
			slot: {
				x: 0,
				y: 0,
			},
			surface: readMainLayoutFn({
				boardHeight: 2,
				boardWidth: 3,
			}),
		};
		Effect.runSync(feedback.renderFx(marker));
		tweens[0]?.onUpdateFn(0.5);
		Effect.runSync(feedback.clearFx);
		expect(stop).toHaveBeenCalledOnce();
		expect(
			feedback.container.children.every(
				(child) =>
					child instanceof Mesh &&
					child.material instanceof MeshBasicNodeMaterial &&
					child.material.opacity === 0 &&
					!child.visible,
			),
		).toBe(true);
		Effect.runSync(feedback.renderFx(marker));
		tweens[1]?.onUpdateFn(0.75);
		const nextFrame = feedback.container.children.map((child) =>
			child instanceof Mesh && child.material instanceof MeshBasicNodeMaterial
				? child.material.opacity
				: undefined,
		);
		tweens[0]?.onUpdateFn(1);
		tweens[0]?.onCompleteFn?.();
		expect(
			feedback.container.children.map((child) =>
				child instanceof Mesh && child.material instanceof MeshBasicNodeMaterial
					? child.material.opacity
					: undefined,
			),
		).toEqual(nextFrame);
		expect(nextFrame).toContain(0.75);
		Effect.runSync(feedback.closeFx);
	});
});
