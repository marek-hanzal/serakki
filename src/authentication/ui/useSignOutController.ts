import { Cause, Effect, Exit, Option } from "effect";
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
	const [pending, setPendingFn] = useState(false);
	const [failed, setFailedFn] = useState(false);
	const [cause, setCauseFn] = useState<Cause.Cause<HostedAuthError>>();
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
		setPendingFn(true);
		setFailedFn(false);
		const exit = await Effect.runPromiseExit(signOutFx, {
			signal: controller.signal,
		});
		if (activeRef.current !== controller) {
			if (Exit.isFailure(exit) && !Cause.hasInterruptsOnly(exit.cause))
				console.error("Sign out failed to retire.", exit.cause);
			return;
		}
		activeRef.current = null;
		setPendingFn(false);
		if (Exit.isSuccess(exit)) return;
		const failure = readExactCauseFailureFn(exit.cause);
		if (Option.isSome(failure) && failure.value instanceof HostedAuthError) setFailedFn(true);
		else setCauseFn(exit.cause);
	};
	if (cause !== undefined) throw cause;
	return {
		pending,
		failed,
		signOutFn,
	};
}
