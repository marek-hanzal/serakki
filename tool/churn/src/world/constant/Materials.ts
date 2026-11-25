import { Uids } from "./Uids";

/** The alternate appearance binds a different Material on the same test artwork. */
export const Materials = [
	{
		uid: Uids.material,
		title: "Fixture",
		artworkUid: Uids.artwork,
	},
	{
		uid: Uids.archiveMaterial,
		title: "Archive seal",
		artworkUid: Uids.artwork,
	},
] as const;
