import { createRoot } from "react-dom/client";
import { Registration } from "../../registration/ui/Registration";
import { LoginForm } from "./LoginForm";
import "../../registration/style/registration.css";

const element = document.getElementById("root");
if (!element) throw new Error("The login document has no mount element.");
const root = createRoot(element);
root.render(<Registration form={<LoginForm />} />);
window.addEventListener("pagehide", (event) => {
	if (!event.persisted) root.unmount();
});
if (import.meta.hot) import.meta.hot.dispose(() => root.unmount());
