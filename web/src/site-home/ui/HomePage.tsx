import { useLocation } from "@tanstack/react-router";
import { SiteShell } from "~web/site-shell/ui/SiteShell";
import { Home } from "./Home";
export function HomePage() {
	const hash = useLocation({
		select: (location) => location.hash,
	});
	return (
		<SiteShell home>
			<Home hash={hash} />
		</SiteShell>
	);
}
