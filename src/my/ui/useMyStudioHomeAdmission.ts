import { useRouter, useRouterState } from "@tanstack/react-router";
import { useCallback, useState } from "react";

export namespace useMyStudioHomeAdmission {
	export interface Props {
		readonly blocked: boolean;
		readonly readBlockedFn: () => boolean;
	}

	export interface Output {
		readonly blocked: boolean;
		readonly readBlockedFn: () => boolean;
	}
}

/** The catalog owns settlement; the mounted Workshop only admits work from its current visit. */
export const useMyStudioHomeAdmission = ({
	blocked,
	readBlockedFn,
}: useMyStudioHomeAdmission.Props): useMyStudioHomeAdmission.Output => {
	const router = useRouter();
	const [visitKey] = useState(() => router.state.location.state.__TSR_key);
	const navigationBlocked = useRouterState({
		select: (state) =>
			state.status === "pending" || state.location.state.__TSR_key !== visitKey,
	});
	const readAdmissionBlockedFn = useCallback(
		() =>
			router.state.status === "pending" ||
			router.state.location.state.__TSR_key !== visitKey ||
			readBlockedFn(),
		[
			router,
			visitKey,
			readBlockedFn,
		],
	);
	return {
		blocked: blocked || navigationBlocked,
		readBlockedFn: readAdmissionBlockedFn,
	};
};
