import { Outlet } from "@tanstack/react-router";
import { SiteShell } from "~/site-shell/ui/SiteShell";
export const LegalLayout = () => (
	<SiteShell>
		<Outlet />
	</SiteShell>
);
