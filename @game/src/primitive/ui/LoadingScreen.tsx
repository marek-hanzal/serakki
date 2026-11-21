import { LoaderCircle } from "lucide-react";
import "./loading-screen.css";

/** Route admission and lazy product entry share one viewport-sized pending surface. */
export function LoadingScreen() {
	return (
		<div data-ui="LoadingScreen">
			<LoaderCircle />
		</div>
	);
}
