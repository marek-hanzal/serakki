import { Effect, Exit, Scope } from "effect";
import { mountBrowserEditorFx } from "./mountBrowserEditorFx";
import "../style/editor-demo.css";

const element = document.getElementById("root");
if (element === null) throw new Error("The Editor document has no mount element.");

const scope = Effect.runSync(Scope.make());
const controller = new AbortController();
const mounted = Effect.runPromise(
	mountBrowserEditorFx(element).pipe(Effect.provideService(Scope.Scope, scope)),
	{
		signal: controller.signal,
	},
);

// A bfcache document keeps its selected runtime; a discarded document retires accepted work first.
const closeDocumentFn = (event: PageTransitionEvent) => {
	if (event.persisted) return;
	controller.abort();
	void mounted
		.catch(() => undefined)
		.then(() => Effect.runPromise(Scope.close(scope, Exit.void)));
};
window.addEventListener("pagehide", closeDocumentFn);

void mounted.catch((cause) => {
	if (controller.signal.aborted) return;
	console.error("The browser Editor could not mount.", cause);
	element.textContent = "The workshop couldn’t open. Reload to try again.";
	void Effect.runPromise(Scope.close(scope, Exit.void));
});

if (import.meta.hot) import.meta.hot.dispose(() => window.location.reload());
