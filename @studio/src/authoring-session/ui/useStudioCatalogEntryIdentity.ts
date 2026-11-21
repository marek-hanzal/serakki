import { useState } from "react";

export namespace useStudioCatalogEntryIdentity {
	export interface Props<Draft> {
		/** The edited entry; absent on a `/new` route. */
		readonly uid: number | undefined;
		/** The UID the `/new` loader reserved. */
		readonly newUid: number | undefined;
		readonly seedFn: (uid: number) => Draft;
	}
	export interface Output<Draft> {
		readonly uid: number;
		readonly isNew: boolean;
		readonly seed: Draft;
	}
}

/**
 * Freezes a catalogue entry's identity and seed at mount: `/new` routes are not keyed, so a loader
 * re-run must not move a mounted draft to another reserved UID.
 */
export const useStudioCatalogEntryIdentity = <Draft>({
	uid,
	newUid,
	seedFn,
}: useStudioCatalogEntryIdentity.Props<Draft>): useStudioCatalogEntryIdentity.Output<Draft> => {
	const [identity] = useState(() => {
		const reserved = uid ?? newUid;
		if (reserved === undefined) throw new Error("New authoring routes require a reserved UID.");
		return {
			uid: reserved,
			isNew: uid === undefined,
			seed: seedFn(reserved),
		};
	});
	return identity;
};
