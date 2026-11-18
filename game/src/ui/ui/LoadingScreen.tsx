import { LoaderCircle } from "lucide-react";
import "./loading-screen.css";

/** Route admission and lazy product entry share one viewport-sized pending surface. */
export function LoadingScreen({ delayMs = 0 }: { readonly delayMs?: number }) {
	return (
		<div data-ui="LoadingScreen">
			<LoaderCircle
				style={{
					animationDelay: `0ms, ${delayMs}ms`,
				}}
			/>
		</div>
	);
}
