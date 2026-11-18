import { Outlet } from "@tanstack/react-router";
import { SiteShell } from "~web/site-shell/ui/SiteShell";
export const LegalLayout = () => (
	<SiteShell>
		<Outlet />
	</SiteShell>
);
