/** Page renditions have one UID/width identity, separate from the original runtime bytes. */
export const readWebsiteImageUrlFn = (uid: string, width: number): string =>
	`/media/images/${encodeURIComponent(uid)}-${width}.avif`;
