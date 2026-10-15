import { StartClient } from "@tanstack/react-start/client";
import { Effect } from "effect";
import { StrictMode } from "react";
import { hydrateRoot } from "react-dom/client";
import { createBrowserAuthFx } from "~/authentication/fx/createBrowserAuthFx";
import { selectStudioRouterFx } from "../../router";
import { createHostedAccountLoginNavigationFx } from "~/account-navigation/fx/createHostedAccountLoginNavigationFx";

/** One document Scope owns auth, the lazily admitted Editor, its routes and the last-acquired React root. */
export const mountStudioDocumentFx = Effect.fn("mountStudioDocumentFx")(function* () {
	const myUrl = import.meta.env.VITE_SERAKKI_MY_URL;
	if (typeof myUrl !== "string" || myUrl.length === 0)
		return yield* Effect.fail(new Error("Studio requires VITE_SERAKKI_MY_URL."));
	const { requestLoginFn } = yield* createHostedAccountLoginNavigationFx({
		myOrigin: myUrl,
		readCurrentUrlFn: () => document.URL,
		replaceFn: (url) => window.location.replace(url),
	});
	const auth = yield* createBrowserAuthFx({
		apiUrl: import.meta.env.VITE_SERAKKI_API_URL,
		requestLoginFn,
		reloadFn: () => window.location.reload(),
	});
	// ssr:false does not defer module evaluation. The runtime import follows real session admission.
	const { createStudioRouterFx } = yield* Effect.tryPromise(
		() => import("./createStudioRouterFx"),
	);
	const router = yield* createStudioRouterFx({
		fetchFn: auth.fetchFn,
		myUrl,
	});
	yield* selectStudioRouterFx(router);
	yield* Effect.acquireRelease(
		Effect.sync(() =>
			hydrateRoot(
				document,
				<StrictMode>
					<StartClient />
				</StrictMode>,
			),
		),
		(root) => Effect.sync(() => root.unmount()),
	);
});
