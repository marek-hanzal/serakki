import { Outlet } from "@tanstack/react-router";
import type { BrowserAuth } from "~/authentication/type/BrowserAuth";
import { TranslationContext } from "~/translation/ui/TranslationContext";
import { translator } from "~/translation/service/translator";
import { MyAuthContext } from "./MyAuthContext";

/** Account admission belongs to the document Scope; every cloud route borrows this exact capability. */
export function MyLayout({ auth }: { readonly auth: BrowserAuth }) {
	return (
		<TranslationContext.Provider value={translator}>
			<MyAuthContext value={auth}>
				<Outlet />
			</MyAuthContext>
		</TranslationContext.Provider>
	);
}
