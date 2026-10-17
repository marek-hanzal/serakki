import { Cause } from "effect";
import { useEffect, useRef } from "react";
import { useMutation } from "@tanstack/react-query";
import { HostedAuthError } from "../error/HostedAuthError";
import type { BrowserAuth } from "../type/BrowserAuth";
import { signOutMutationOptions } from "../mutation/signOutMutationOptions";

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
	const mutation = useMutation(signOutMutationOptions);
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
		await mutation
			.mutateAsync({
				signOutFx,
				signal: controller.signal,
			})
			.catch((cause: Cause.Cause<HostedAuthError>) => {
				if (activeRef.current !== controller && !Cause.hasInterruptsOnly(cause))
					console.error("Sign out failed to retire.", cause);
			});
		if (activeRef.current === controller) activeRef.current = null;
	};
	return {
		pending: mutation.isPending,
		failed: mutation.isError,
		signOutFn,
	};
}
