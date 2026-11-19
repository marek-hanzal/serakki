import { useNavigate, useRouter } from "@tanstack/react-router";
import { Effect } from "effect";
import { useMemo } from "react";

/** Owns standalone Settings Back acknowledgement, fallback and observer cleanup. */
export const useLauncherSettingsBack = (): Effect.Effect<void, unknown, never> => {
	const router = useRouter();
	const navigateFn = useNavigate();
	return useMemo(() => {
		return Effect.suspend(() => {
			if (router.history.canGoBack()) {
				return Effect.callback<void, unknown>((resumeFn) => {
					// Browser Back acknowledges asynchronously; earlier route resolution is unrelated.
					let traversed = false;
					const stopHistoryFn = router.history.subscribe(({ action }) => {
						if (action.type === "BACK") traversed = true;
					});
					const stopResolvedFn = router.subscribe("onResolved", () => {
						if (!traversed) return;
						cleanupFn();
						resumeFn(Effect.void);
					});
					const cleanupFn = () => {
						stopHistoryFn();
						stopResolvedFn();
					};
					try {
						router.history.back();
					} catch (error) {
						cleanupFn();
						resumeFn(Effect.fail(error));
					}
					return Effect.sync(cleanupFn);
				});
			}
			return Effect.tryPromise({
				try: () =>
					navigateFn({
						to: "/desktop/main-menu",
						replace: true,
					}),
				catch: (error) => error,
			}).pipe(Effect.asVoid);
		});
	}, [
		navigateFn,
		router,
	]);
};
