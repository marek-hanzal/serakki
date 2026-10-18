import { lazy, Suspense, useContext, type PropsWithChildren } from "react";
import { Canvas } from "~/ui/ui/Canvas";
import { LoadingScreen } from "~/ui/ui/LoadingScreen";
import { MyAuthContext } from "./MyAuthContext";

const My = lazy(() =>
	import("./My").then((module) => ({
		default: module.My,
	})),
);

/** Hub presentation borrows the cloud branch's exact admitted identity. */
export function MyDocument({ children }: PropsWithChildren) {
	const auth = useContext(MyAuthContext);
	if (auth === undefined) throw new Error("The dashboard requires cloud account admission.");
	return (
		<Canvas>
			<Suspense fallback={<LoadingScreen />}>
				<My signOutFx={auth.signOutFx}>{children}</My>
			</Suspense>
		</Canvas>
	);
}
