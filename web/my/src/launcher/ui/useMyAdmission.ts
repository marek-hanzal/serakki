import { Cause, Effect, Exit, Option, type Scope } from "effect";
import { useEffect, useMemo, useState } from "react";
import { useRouter } from "@tanstack/react-router";
import { createHostedAccountLoginNavigationFx } from "~/account-navigation/fx/createHostedAccountLoginNavigationFx";
import { readExactCauseFailureFn } from "~/application-diagnostics/fn/readExactCauseFailureFn";
import { HostedAuthError } from "~/authentication/error/HostedAuthError";
import { createBrowserAuthFx } from "~/authentication/fx/createBrowserAuthFx";
import type { BrowserAuth } from "~/authentication/type/BrowserAuth";

export namespace useMyAdmission {
	export interface Props {
		readonly admissionFx?: Effect.Effect<BrowserAuth, HostedAuthError, Scope.Scope>;
	}
	export type Output =
		| {
				readonly type: "checking";
		  }
		| {
				readonly type: "admitted";
				readonly auth: BrowserAuth;
		  }
		| {
				readonly type: "unavailable";
		  }
		| {
				readonly type: "failed";
				readonly cause: Cause.Cause<HostedAuthError>;
		  };
}

/** Authentication stays scoped to the desktop subtree and never enters serialized route data. */
export function useMyAdmission({ admissionFx }: useMyAdmission.Props): useMyAdmission.Output {
	const router = useRouter();
	const authenticateFx = useMemo(
		() =>
			admissionFx ??
			Effect.gen(function* () {
				const { requestLoginFn } = yield* createHostedAccountLoginNavigationFx({
					myOrigin: import.meta.env.VITE_SERAKKI_MY_URL,
					readCurrentUrlFn: () =>
						new URL(router.state.location.href, import.meta.env.VITE_SERAKKI_MY_URL)
							.href,
					replaceFn: (url) => window.location.replace(url),
				});
				return yield* createBrowserAuthFx({
					apiUrl: import.meta.env.VITE_SERAKKI_API_URL,
					requestLoginFn,
					reloadFn: () => window.location.reload(),
				});
			}),
		[
			admissionFx,
			router,
		],
	);
	const [state, setStateFn] = useState<useMyAdmission.Output>({
		type: "checking",
	});
	useEffect(() => {
		const controller = new AbortController();
		void Effect.runPromiseExit(
			Effect.scoped(
				Effect.gen(function* () {
					const auth = yield* authenticateFx;
					yield* Effect.sync(() =>
						setStateFn({
							type: "admitted",
							auth,
						}),
					);
					yield* Effect.never;
				}),
			),
			{
				signal: controller.signal,
			},
		).then((exit) => {
			if (
				Exit.isSuccess(exit) ||
				(controller.signal.aborted && Cause.hasInterruptsOnly(exit.cause))
			)
				return;
			const failure = readExactCauseFailureFn(exit.cause);
			if (Option.isSome(failure) && failure.value instanceof HostedAuthError) {
				if (!controller.signal.aborted)
					setStateFn({
						type: "unavailable",
					});
			} else if (controller.signal.aborted) console.error("My failed to close.", exit.cause);
			else
				setStateFn({
					type: "failed",
					cause: exit.cause,
				});
		});
		return () => controller.abort();
	}, [
		authenticateFx,
	]);
	return state;
}
