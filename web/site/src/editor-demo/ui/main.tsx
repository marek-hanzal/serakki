import { Effect } from "effect";
import { mountBrowserDocumentFx } from "~/application-runtime/fx/mountBrowserDocumentFx";
import { mountBrowserEditorFx } from "./mountBrowserEditorFx";
import "../style/editor-demo.css";

const element = document.getElementById("root");
if (element === null) throw new Error("The Editor document has no mount element.");

void Effect.runPromise(mountBrowserDocumentFx(mountBrowserEditorFx(element))).catch((cause) => {
	console.error("The browser Editor could not mount.", cause);
	element.textContent = "The workshop couldn’t open. Reload to try again.";
});

if (import.meta.hot) import.meta.hot.dispose(() => window.location.reload());
