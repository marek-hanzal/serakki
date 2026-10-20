import { Outlet } from "@tanstack/react-router";
import type { BrowserAuth } from "~/authentication/type/BrowserAuth";
import { TranslationContext } from "~/translation/ui/TranslationContext";
import { translator } from "~/translation/service/translator";
import { MyAuthContext } from "./MyAuthContext";
import { MyViewportMinimumWidth } from "~/my/constant/MyViewportMinimumWidth";
import { readDataUiFn } from "~/ui/fn/readDataUiFn";
import { MyViewportNotice } from "./MyViewportNotice";
import { useMyViewportController } from "./useMyViewportController";

/** Account admission belongs to the document Scope; every cloud route borrows this exact capability. */
export function MyLayout({ auth }: { readonly auth: BrowserAuth }) {
	const viewport = useMyViewportController();
	return (
		<TranslationContext.Provider value={translator}>
			<MyAuthContext value={auth}>
				<div
					{...readDataUiFn({
						dataUi: "MyLayout",
						state: {
							available: viewport.available,
						},
					})}
					className="group/my relative size-full min-h-0 min-w-0 overflow-hidden [--ak-primary-action-font-weight:800] [--ak-primary-action-foreground:var(--ak-foreground)] [--ak-primary-action-text-shadow:var(--text-shadow-raised-action)]"
				>
					<div
						className="size-full group-data-[ui-available=false]/my:invisible"
						style={{
							minWidth: MyViewportMinimumWidth,
						}}
						inert={!viewport.available}
					>
						<Outlet />
					</div>
					{viewport.available ? null : <MyViewportNotice />}
				</div>
			</MyAuthContext>
		</TranslationContext.Provider>
	);
}
