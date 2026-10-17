import { Cause, Effect, Exit, Option } from "effect";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import { useEffect, useRef, useState } from "react";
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

/** Claims before React updates and retires the request before a successor can receive its result. */
export function useSignOutController({
	signOutFx,
}: useSignOutController.Props): useSignOutController.Output {
	const activeRef = useRef<AbortController | null>(null);
	const mountedRef = useRef(false);
	const [result, setResultFn] = useState<AsyncResult.AsyncResult<void, HostedAuthError>>(
		AsyncResult.initial(),
	);
	useEffect(() => {
		mountedRef.current = true;
		return () => {
			mountedRef.current = false;
			activeRef.current?.abort();
			activeRef.current = null;
		};
	}, []);
	const signOutFn = async () => {
		if (!mountedRef.current || activeRef.current !== null) return;
		const controller = new AbortController();
		activeRef.current = controller;
		setResultFn(AsyncResult.initial(true));
		const exit = await Effect.runPromiseExit(signOutFx, {
			signal: controller.signal,
		});
		if (activeRef.current !== controller) {
			if (Exit.isFailure(exit) && !Cause.hasInterruptsOnly(exit.cause))
				console.error("Sign out failed to retire.", exit.cause);
			return;
		}
		activeRef.current = null;
		setResultFn(AsyncResult.fromExit(exit));
	};
	if (AsyncResult.isFailure(result)) {
		const failure = readExactCauseFailureFn(result.cause);
		if (!(Option.isSome(failure) && failure.value instanceof HostedAuthError))
			throw result.cause;
	}

	return {
		pending: result.waiting,
		failed: AsyncResult.isFailure(result),
		signOutFn,
	};
}
