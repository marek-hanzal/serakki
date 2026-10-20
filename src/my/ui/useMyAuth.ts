import { use } from "react";
import type { BrowserAuth } from "~/authentication/type/BrowserAuth";
import { MyAuthContext } from "./MyAuthContext";

export function useMyAuth(): BrowserAuth {
	const auth = use(MyAuthContext);
	if (auth === undefined) throw new Error("Hub requires its admitted account.");
	return auth;
}
