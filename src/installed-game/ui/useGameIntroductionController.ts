import { Cause, Exit } from "effect";
import { useLayoutEffect, useMemo, useRef, useSyncExternalStore } from "react";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { type PackageGameEngine } from "~/installed-game/type/PackageGameEngine";
import * as AtomRef from "effect/reactivity/AtomRef";
import * as AsyncResult from "effect/reactivity/AsyncResult";

export namespace useGameIntroductionController {
	export interface Props {
		readonly game: Pick<PackageGameEngine, "introduction" | "reportCriticalFailureFn">;
	}
	export interface Output {
		readonly content: string | undefined;
		readonly pending: boolean;
		readonly continueFn: () => void;
	}
}

/** UI admission for the exact installed game's one pending first-start welcome. */
export const useGameIntroductionController = ({
	game,
}: useGameIntroductionController.Props): useGameIntroductionController.Output => {
	const owner = useMemo(() => {
		const resultRef = AtomRef.make<AsyncResult.AsyncResult<string | undefined, unknown>>(
			AsyncResult.initial(),
		);
		return {
			resultRef,
			readResultFn: () => resultRef.value,
			subscribeResultFn: (notifyFn: () => void) => resultRef.subscribe(notifyFn),
		};
	}, [
		game,
	]);
	const { resultRef } = owner;
	const result = useSyncExternalStore(
		owner.subscribeResultFn,
		owner.readResultFn,
		owner.readResultFn,
	);
	const leaseRef = useRef<
		| {
				readonly owner: typeof owner;
		  }
		| undefined
	>(undefined);
	useLayoutEffect(() => {
		leaseRef.current = {
			owner,
		};
		return () => {
			leaseRef.current = undefined;
		};
	}, [
		owner,
	]);
	const continueFn = () => {
		const lease = leaseRef.current;
		const introduction = game.introduction;
		if (lease?.owner !== owner || resultRef.value.waiting || introduction === undefined) return;
		const content = introduction.readFn();
		if (content === undefined) return;
		// Acknowledgement precedes the native save flush; hold this welcome until accepted settlement.
		const pending = AsyncResult.success<string | undefined, unknown>(content, {
			waiting: true,
		});
		resultRef.set(pending);
		// Scene retirement drops only its continuation; the accepted Game command still settles.
		void RendererRuntime.runPromiseExit(introduction.continueFx).then((exit) => {
			if (leaseRef.current !== lease) {
				if (resultRef.value === pending) resultRef.set(AsyncResult.initial());
				return;
			}
			resultRef.set(AsyncResult.fromExit(Exit.map(exit, () => undefined)));
			if (Exit.isFailure(exit) && !Cause.hasInterruptsOnly(exit.cause))
				game.reportCriticalFailureFn("game-runtime", exit.cause);
		});
	};
	return {
		content:
			result.waiting && AsyncResult.isSuccess(result)
				? result.value
				: game.introduction?.readFn(),
		pending: result.waiting,
		continueFn,
	};
};
