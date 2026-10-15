import { StartClient } from "@tanstack/react-start/client";
import { Effect } from "effect";
import { hydrateRoot } from "react-dom/client";
import { mountBrowserDocumentFx } from "~/application-runtime/fx/mountBrowserDocumentFx";

// Start owns the only document root; discard joins its view cleanup, while bfcache retains it.
void Effect.runPromise(
	mountBrowserDocumentFx(
		Effect.acquireRelease(
			Effect.sync(() => hydrateRoot(document, <StartClient />)),
			(root) => Effect.sync(() => root.unmount()),
		),
	),
);

if (import.meta.hot) import.meta.hot.dispose(() => window.location.reload());
