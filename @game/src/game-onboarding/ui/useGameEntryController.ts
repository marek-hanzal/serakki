import type { RouteLease } from "~/routing/type/RouteLease";
import { match } from "ts-pattern";
import { Cause, Effect, Exit, Option } from "effect";
import { useCallback, useLayoutEffect, useMemo, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { RendererRuntime } from "~/renderer/service/RendererRuntime";
import { readExactCauseFailureFn } from "~/effect-cause/fn/readExactCauseFailureFn";
import type { GameEntry } from "~/game-onboarding/type/GameEntry";
import { completeTutorialFx } from "~/game-onboarding/fx/completeTutorialFx";

export namespace useGameEntryController {
	export interface Props {
		readonly entryLease: RouteLease<GameEntry>;
		readonly readAdmittedFn?: () => boolean;
		readonly onEnterFn: () => Promise<void>;
		readonly onReturnFn: () => Promise<void>;
	}
	export type Page = 0 | 1 | 2 | 3 | 4 | "letter";
	export type State =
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

/** Preparation owns media and the host alone admits the actual Game; only entering the world (Enter world, or finishing a pack without a letter) completes the tutorial preference. */
export const useGameEntryController = ({
	entryLease,
	readAdmittedFn,
	onEnterFn,
	onReturnFn,
}: useGameEntryController.Props): useGameEntryController.Output => {
	const [state, setStateFn] = useState<useGameEntryController.State>({
		kind: "ready",
		entry: entryLease.value,
		page: entryLease.value.tutorialSeen ? "letter" : 0,
		pending: false,
	});
	const [preparedLease, setPreparedLeaseFn] = useState(entryLease);
	if (preparedLease !== entryLease) {
		setPreparedLeaseFn(entryLease);
		setStateFn({
			kind: "ready",
			entry: entryLease.value,
			page: entryLease.value.tutorialSeen ? "letter" : 0,
			pending: false,
		});
	}
	const callbackLifetime = useMemo<{
		controller: AbortController | null;
	}>(
		() => ({
			controller: null,
		}),
		[
			entryLease,
		],
	);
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
	useLayoutEffect(() => {
		const owner = new AbortController();
		ownerRef.current = owner;
		callbackLifetime.controller = owner;
		pendingRef.current = false;
		const releaseFx = RendererRuntime.runSync(entryLease.retainFx);
		return () => {
			ownerRef.current = null;
			transitionRef.current?.skipTransition();
			owner.abort();
			void RendererRuntime.runPromiseExit(releaseFx).then((exit) => {
				if (Exit.isFailure(exit)) console.error("Game entry failed to close.", exit.cause);
			});
		};
	}, [
		entryLease,
		callbackLifetime,
	]);

	const changePageFn = (page: useGameEntryController.Page) => {
		if (readAdmittedFn?.() === false) return;
		const callbackOwner = callbackLifetime.controller;
		if (
			callbackOwner === null ||
			callbackOwner.signal.aborted ||
			ownerRef.current !== callbackOwner
		)
			return;
		if (state.kind !== "ready" || page === state.page || transitionRef.current !== null) return;
		const updateFn = () => {
			if (
				callbackOwner.signal.aborted ||
				ownerRef.current !== callbackOwner ||
				readAdmittedFn?.() === false
			)
				return;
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
		if (readAdmittedFn?.() === false) return;
		const owner = callbackLifetime.controller;
		if (ownerRef.current !== owner) return;
		if (
			// biome-ignore lint/plugin/review-long-condition: Entry needs a ready package owned by the current live visit and excludes any in-flight preparation or transition.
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
					if (!state.entry.tutorialSeen) yield* completeTutorialFx();
					if (
						owner.signal.aborted ||
						ownerRef.current !== owner ||
						readAdmittedFn?.() === false
					)
						return;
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
			if (readAdmittedFn?.() === false) return;
			const owner = callbackLifetime.controller;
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
					.with("letter", () => 4 as const)
					.with(4, () => 3 as const)
					.with(3, () => 2 as const)
					.with(2, () => 1 as const)
					.with(0, 1, () => 0 as const)
					.exhaustive(),
			);
		},
		nextFn: () => {
			if (state.kind !== "ready" || pendingRef.current) return;
			if (state.page === "letter" || state.page === 4)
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
						.with(3, () => 4 as const)
						.exhaustive(),
				);
		},
		skipFn: () => {
			if (state.kind !== "ready") return;
			finishFn((state.entry.config.meta.introduction?.trim().length ?? 0) === 0);
		},
	};
};
