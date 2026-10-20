import { Effect, Fiber, Random } from "effect";
import { useLayoutEffect, useState } from "react";

import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";

interface CornerPortraitPeekState {
	readonly activePortraitUrl: string | undefined;
	readonly sizePx: number;
}

const initialState: CornerPortraitPeekState = {
	activePortraitUrl: undefined,
	sizePx: 208,
};

export namespace useCornerPortraitPeek {
	export interface Props {
		readonly active: boolean;
		readonly portraitUrls: readonly string[];
	}
}

/** Owns the current peek's exact portrait and retires both its show and hide waits together. */
export const useCornerPortraitPeek = ({ active, portraitUrls }: useCornerPortraitPeek.Props) => {
	const [peek, setPeekFn] = useState(initialState);
	useLayoutEffect(() => {
		setPeekFn(initialState);
		if (!active || portraitUrls.length === 0) return;
		let disposed = false;
		let previousPortraitUrl: string | undefined;
		const fiber = RendererRuntime.runFork(
			Effect.gen(function* () {
				while (!disposed) {
					yield* Effect.sleep(yield* Random.nextBetween(350, 2_800));
					if (disposed) return;
					const candidates = portraitUrls.filter((url) => url !== previousPortraitUrl);
					const nextUrl =
						candidates[Math.floor((yield* Random.next) * candidates.length)] ??
						portraitUrls[0];
					previousPortraitUrl = nextUrl;
					setPeekFn({
						activePortraitUrl: nextUrl,
						sizePx: Math.round(yield* Random.nextBetween(176, 248)),
					});
					yield* Effect.sleep(yield* Random.nextBetween(1_100, 2_300));
					if (disposed) return;
					setPeekFn((current) => ({
						...current,
						activePortraitUrl: undefined,
					}));
					yield* Effect.sleep(yield* Random.nextBetween(700, 3_200));
				}
			}),
		);
		return () => {
			disposed = true;
			RendererRuntime.runFork(Fiber.interrupt(fiber));
		};
	}, [
		active,
		portraitUrls,
	]);
	return {
		activePortraitUrl: active ? peek.activePortraitUrl : undefined,
		sizePx: peek.sizePx,
	};
};
