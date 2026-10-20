import { useRouter } from "@tanstack/react-router";
import { useCallback, useMemo } from "react";
import type { GameDocumentNavigation } from "../type/GameDocumentNavigation";

/** Cloud return intent uses the document's single typed router. */
export function useCloudGameNavigation(packageId: string) {
	const router = useRouter();
	const returnToMyFn = useCallback(
		() =>
			router.navigate({
				to: packageId === "serakki-mini" ? "/my/mini/home" : "/my/serakki/home",
			}),
		[
			router,
			packageId,
		],
	);
	const navigation = useMemo(
		() =>
			({
				returnToMyFn,
				reloadFn: () => window.location.reload(),
			}) satisfies GameDocumentNavigation,
		[
			returnToMyFn,
		],
	);
	return navigation;
}
