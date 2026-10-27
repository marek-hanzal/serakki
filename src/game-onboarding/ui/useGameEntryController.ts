import { match } from "ts-pattern";
import { Cause, Effect, Exit, Option } from "effect";
import { useCallback, useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { readExactCauseFailureFn } from "~/application-diagnostics/fn/readExactCauseFailureFn";
import { prepareGameEntryFx } from "~/game-onboarding/fx/prepareGameEntryFx";
import { transitionGameEntryFx } from "~/game-onboarding/fx/transitionGameEntryFx";
import type { GameEntry } from "~/game-onboarding/type/GameEntry";

export namespace useGameEntryController {
	export interface Props {
		readonly packageId: string;
		readonly newGame?: boolean;
		readonly onEnterFn: () => Promise<void>;
		readonly onReturnFn: () => Promise<void>;
	}
	export type Page = 0 | 1 | 2 | 3 | "letter";
	export type State =
		| {
				readonly kind: "loading";
		  }
		| {
				readonly kind: "entering";
		  }
		| {
				readonly kind: "ready";
				readonly entry: GameEntry;
				readonly page: Page;
				readonly pending: boolean;
		  }
		| {
				readonly kind: "failed";
				readonly error: unknown;
		  };
	export interface Output {
		readonly state: State;
		readonly previousFn: () => void;
		readonly nextFn: () => void;
		readonly skipFn: () => void;
		readonly returnFn: () => void;
	}
}

/** Preparation owns media and the host alone admits the actual Game; pages never acknowledge entry. */
export const useGameEntryController = ({
	packageId,
	newGame,
	onEnterFn,
	onReturnFn,
}: useGameEntryController.Props): useGameEntryController.Output => {
	const [state, setStateFn] = useState<useGameEntryController.State>({
		kind: "loading",
	});
	const ownerRef = useRef<AbortController | null>(null);
	const pendingRef = useRef(false);
	const transitionRef = useRef<ViewTransition | null>(null);
	const publishFailureFn = useCallback((cause: Cause.Cause<unknown>) => {
		const failure = readExactCauseFailureFn(cause);
		setStateFn({
			kind: "failed",
			error: Option.isSome(failure) ? failure.value : cause,
		});
	}, []);
	useEffect(() => {
		const owner = new AbortController();
		ownerRef.current = owner;
		pendingRef.current = false;
		setStateFn({
			kind: "loading",
		});
		void RendererRuntime.runPromiseExit(
			Effect.scoped(
				Effect.gen(function* () {
					const entry = yield* prepareGameEntryFx(packageId, newGame);
					if (owner.signal.aborted) return;
					if (
						entry === null ||
						(entry.tutorialSeen &&
							(entry.config.meta.introduction?.trim().length ?? 0) === 0)
					) {
						pendingRef.current = true;
						yield* Effect.promise(onEnterFn);
					} else {
						yield* transitionGameEntryFx(() => {
							if (owner.signal.aborted || ownerRef.current !== owner) return;
							flushSync(() =>
								setStateFn({
									kind: "ready",
									entry,
									page: entry.tutorialSeen ? "letter" : 0,
									pending: false,
								}),
							);
						});
					}
					yield* Effect.never;
				}),
			),
			{
				signal: owner.signal,
			},
		).then((exit) => {
			if (Exit.isFailure(exit) && !owner.signal.aborted) publishFailureFn(exit.cause);
			else if (Exit.isFailure(exit) && !Cause.hasInterruptsOnly(exit.cause))
				console.error("Game entry failed to close.", exit.cause);
		});
		return () => {
			ownerRef.current = null;
			transitionRef.current?.skipTransition();
			owner.abort();
		};
	}, [
		packageId,
		newGame,
		onEnterFn,
		publishFailureFn,
	]);

	const callbackOwner = ownerRef.current;
	const changePageFn = (page: useGameEntryController.Page) => {
		if (
			callbackOwner === null ||
			callbackOwner.signal.aborted ||
			ownerRef.current !== callbackOwner
		)
			return;
		if (state.kind !== "ready" || page === state.page || transitionRef.current !== null) return;
		const updateFn = () => {
			if (callbackOwner.signal.aborted || ownerRef.current !== callbackOwner) return;
			flushSync(() =>
				setStateFn({
					...state,
					page,
					pending: false,
				}),
			);
		};
		if (
			typeof document.startViewTransition !== "function" ||
			document.hidden ||
			document.activeViewTransition != null
		) {
			updateFn();
			return;
		}
		const forward = page === "letter" || (state.page !== "letter" && page > state.page);
		const transition = document.startViewTransition({
			types: [
				"serakki-tutorial",
				forward ? "tutorial-forward" : "tutorial-back",
			],
			update: updateFn,
		});
		transitionRef.current = transition;
		void transition.ready.catch(() => undefined);
		void transition.updateCallbackDone.catch((cause) => {
			if (!callbackOwner.signal.aborted && ownerRef.current === callbackOwner)
				publishFailureFn(Cause.die(cause));
		});
		void transition.finished
			.catch(() => undefined)
			.finally(() => {
				if (transitionRef.current === transition) transitionRef.current = null;
			});
	};
	const finishFn = (enter: boolean) => {
		const owner = callbackOwner;
		if (ownerRef.current !== owner) return;
		if (
			state.kind !== "ready" ||
			owner === null ||
			owner.signal.aborted ||
			pendingRef.current ||
			transitionRef.current !== null
		)
			return;
		pendingRef.current = true;
		setStateFn({
			...state,
			pending: true,
		});
		void RendererRuntime.runPromiseExit(
			Effect.gen(function* () {
				if (owner.signal.aborted) return;
				if (enter) {
					// Practice must retire its live Board before installed acquisition; a static letter can stay.
					if (state.page !== "letter")
						yield* transitionGameEntryFx(() => {
							if (owner.signal.aborted || ownerRef.current !== owner) return;
							flushSync(() =>
								setStateFn({
									kind: "entering",
								}),
							);
						});
					if (owner.signal.aborted || ownerRef.current !== owner) return;
					yield* Effect.promise(onEnterFn);
				} else {
					pendingRef.current = false;
					changePageFn("letter");
				}
			}),
			{
				signal: owner.signal,
			},
		).then((exit) => {
			if (!owner.signal.aborted && Exit.isFailure(exit)) publishFailureFn(exit.cause);
		});
	};
	return {
		state,
		returnFn: () => {
			const owner = callbackOwner;
			if (owner === null || owner.signal.aborted || ownerRef.current !== owner) return;
			if (state.kind !== "ready" || pendingRef.current) return;
			pendingRef.current = true;
			transitionRef.current?.skipTransition();
			setStateFn({
				...state,
				pending: true,
			});
			void RendererRuntime.runPromiseExit(Effect.promise(onReturnFn), {
				signal: owner.signal,
			}).then((exit) => {
				if (!owner.signal.aborted && Exit.isFailure(exit)) publishFailureFn(exit.cause);
			});
		},
		previousFn: () => {
			if (state.kind !== "ready" || pendingRef.current) return;
			changePageFn(
				match(state.page)
					.with("letter", () => 3 as const)
					.with(3, () => 2 as const)
					.with(2, () => 1 as const)
					.with(0, 1, () => 0 as const)
					.exhaustive(),
			);
		},
		nextFn: () => {
			if (state.kind !== "ready" || pendingRef.current) return;
			if (state.page === "letter" || state.page === 3)
				finishFn(
					state.page === "letter" ||
						(state.entry.config.meta.introduction?.trim().length ?? 0) === 0,
				);
			else
				changePageFn(
					match(state.page)
						.with(0, () => 1 as const)
						.with(1, () => 2 as const)
						.with(2, () => 3 as const)
						.exhaustive(),
				);
		},
		skipFn: () => {
			if (state.kind !== "ready") return;
			finishFn((state.entry.config.meta.introduction?.trim().length ?? 0) === 0);
		},
	};
};
