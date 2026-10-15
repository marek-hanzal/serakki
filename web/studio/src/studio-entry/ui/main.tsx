import { Effect } from "effect";
import { mountBrowserDocumentFx } from "~/application-runtime/fx/mountBrowserDocumentFx";
import { mountStudioFx } from "./mountStudioFx";
import "../style/studio.css";

const element = document.getElementById("root");
if (element === null) throw new Error("The Studio document has no mount element.");
const myUrl = import.meta.env.VITE_SERAKKI_MY_URL;
if (typeof myUrl !== "string" || myUrl.length === 0)
	throw new Error("Studio requires VITE_SERAKKI_MY_URL.");

void Effect.runPromise(mountBrowserDocumentFx(mountStudioFx(element, myUrl))).catch((cause) => {
	console.error("Serakki Studio could not open.", cause);
	const status = document.createElement("main");
	status.dataset.ui = "StudioStatus";
	const title = document.createElement("h1");
	title.textContent = "Studio could not open";
	const message = document.createElement("p");
	message.textContent = "Reload to try again, or return to My to choose another project.";
	const back = document.createElement("a");
	back.href = myUrl;
	back.textContent = "Back to My";
	status.append(title, message, back);
	element.replaceChildren(status);
});

if (import.meta.hot) import.meta.hot.dispose(() => window.location.reload());
