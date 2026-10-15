import { createContext, use } from "react";
import type { BrowserAuth } from "~/authentication/type/BrowserAuth";

export const MyAuthContext = createContext<BrowserAuth | undefined>(undefined);

export function useMyAuth(): BrowserAuth {
	const auth = use(MyAuthContext);
	if (auth === undefined) throw new Error("My dashboard requires its admitted account.");
	return auth;
}
