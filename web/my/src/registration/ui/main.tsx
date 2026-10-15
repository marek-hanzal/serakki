import { createRoot } from "react-dom/client";
import { Registration } from "./Registration";
import "../style/registration.css";

const element = document.getElementById("root");
if (element === null) throw new Error("The registration document has no mount element.");

const root = createRoot(element);
root.render(<Registration />);
window.addEventListener("pagehide", (event) => {
	if (!event.persisted) root.unmount();
});

if (import.meta.hot) import.meta.hot.dispose(() => root.unmount());
