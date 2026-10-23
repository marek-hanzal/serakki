import { useCallback } from "react";
import { useMyHomeNavigation } from "./useMyHomeNavigation";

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
	const navigation = useMyHomeNavigation();
	const readAdmissionBlockedFn = useCallback(
		() => !navigation.readAdmittedFn() || readBlockedFn(),
		[
			navigation.readAdmittedFn,
			readBlockedFn,
		],
	);
	return {
		blocked: blocked || navigation.blocked,
		readBlockedFn: readAdmissionBlockedFn,
	};
};
