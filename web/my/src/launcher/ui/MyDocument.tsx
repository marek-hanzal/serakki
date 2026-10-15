import { lazy, Suspense } from "react";
import { useDesktopViewport } from "~/ui/ui/useDesktopViewport";
import { Canvas } from "~/ui/ui/Canvas";
import { MobileMy } from "./MobileMy";
import { MyAuthContext } from "./MyAuthContext";
import { useMyAdmission } from "./useMyAdmission";

// The dashboard module is requested only after viewport and session admission.
const My = lazy(() =>
	import("./My").then((module) => ({
		default: module.My,
	})),
);

function DesktopMyDocument(props: useMyAdmission.Props) {
	const state = useMyAdmission(props);
	if (state.type === "failed") throw state.cause;
	if (state.type === "checking") return <p>Checking your session…</p>;
	if (state.type === "unavailable")
		return (
			<p>
				Serakki could not open.{" "}
				<button
					type="button"
					onClick={() => window.location.reload()}
				>
					Reload
				</button>
			</p>
		);
	return (
		<MyAuthContext value={state.auth}>
			<Suspense fallback={<p>Opening Serakki…</p>}>
				<My signOutFx={state.auth.signOutFx} />
			</Suspense>
		</MyAuthContext>
	);
}

/** The desktop subtree retires authentication and requests; mobile stays public. */
export function MyDocument(props: useMyAdmission.Props) {
	const desktop = useDesktopViewport();
	return <Canvas>{desktop ? <DesktopMyDocument {...props} /> : <MobileMy />}</Canvas>;
}
