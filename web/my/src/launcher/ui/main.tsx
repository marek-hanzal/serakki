import { Effect } from "effect";
import { z } from "zod";
import { createRoot } from "react-dom/client";
import { mountBrowserDocumentFx } from "~/application-runtime/fx/mountBrowserDocumentFx";
import { Canvas } from "~/ui/ui/Canvas";
import { MyDocument } from "./MyDocument";
import { mountMyFx } from "./mountMyFx";
import "../style/my.css";

const mountDesktopFx = (element: HTMLElement) =>
	mountMyFx({
		element,
		apiUrl: import.meta.env.VITE_SERAKKI_API_URL,
		myUrl: import.meta.env.VITE_SERAKKI_MY_URL,
		catalogUrls: z.array(z.url()).parse(JSON.parse(import.meta.env.VITE_SERAKKI_CATALOG_URLS)),
	});

const element = document.getElementById("root");
if (element === null) throw new Error("The My document has no mount element.");
void Effect.runPromise(
	mountBrowserDocumentFx(
		Effect.gen(function* () {
			const root = yield* Effect.acquireRelease(
				Effect.sync(() => createRoot(element)),
				(root) => Effect.sync(() => root.unmount()),
			);
			root.render(
				<Canvas>
					<MyDocument mountFx={mountDesktopFx} />
				</Canvas>,
			);
		}),
	),
);

if (import.meta.hot) import.meta.hot.dispose(() => window.location.reload());
