import { Cause, Effect, Exit, Option } from "effect";
import * as AtomRef from "effect/reactivity/AtomRef";
import { useAtomRef } from "@effect/atom-react";
import { useLayoutEffect, useState } from "react";
import { readExactCauseFailureFn } from "~/application-diagnostics/fn/readExactCauseFailureFn";
import { HostedAuthError } from "../error/HostedAuthError";
import type { BrowserAuth } from "../type/BrowserAuth";

export namespace useSignOutController {
	export interface Props {
		readonly signOutFx: BrowserAuth["signOutFx"];
	}
	export interface Output {
		readonly pending: boolean;
		readonly failed: boolean;
		readonly signOutFn: () => Promise<void>;
	}
}

type SignOutState =
	| {
			readonly kind: "retired" | "idle";
	  }
	| {
			readonly kind: "pending";
			readonly controller: AbortController;
	  }
	| {
			readonly kind: "settled";
			readonly exit: Exit.Exit<void, HostedAuthError>;
	  };

/** One mounted capability owns sign-out admission, cancellation and its full settled Exit. */
export function useSignOutController({
	signOutFx,
}: useSignOutController.Props): useSignOutController.Output {
	const [owner] = useState(() =>
		AtomRef.make<SignOutState>({
			kind: "retired",
		}),
	);
	const state = useAtomRef(owner);
	useLayoutEffect(() => {
		owner.set({
			kind: "idle",
		});
		return () => {
			const current = owner.value;
			// Retire presentation before aborting; the invocation still joins accepted domain work.
			owner.set({
				kind: "retired",
			});
			if (current.kind === "pending") current.controller.abort();
		};
	}, [
		owner,
	]);
	const signOutFn = async () => {
		const current = owner.value;
		if (current.kind === "retired" || current.kind === "pending") return;
		const request = {
			kind: "pending",
			controller: new AbortController(),
		} satisfies SignOutState;
		owner.set(request);
		const exit = await Effect.runPromiseExit(signOutFx, {
			signal: request.controller.signal,
		});
		if (owner.value !== request) {
			if (Exit.isFailure(exit) && !Cause.hasInterruptsOnly(exit.cause))
				console.error("Sign out failed to retire.", exit.cause);
			return;
		}
		owner.set({
			kind: "settled",
			exit,
		});
	};
	const exit = state.kind === "settled" ? state.exit : undefined;
	if (exit !== undefined && Exit.isFailure(exit)) {
		const failure = readExactCauseFailureFn(exit.cause);
		if (!(Option.isSome(failure) && failure.value instanceof HostedAuthError)) throw exit.cause;
	}

	return {
		pending: state.kind === "pending",
		failed: exit !== undefined && Exit.isFailure(exit),
		signOutFn,
	};
}
