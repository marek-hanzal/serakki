/** The authored title describes the public image; exact UID and width keep renditions distinct. */
export const readWebsiteImageUrlFn = (uid: string, width: number, title: string): string => {
	const name =
		title
			.normalize("NFKD")
			.replace(/[\u0300-\u036f]/g, "")
			.toLowerCase()
			.replace(/[^a-z0-9]+/g, "-")
			.replace(/^-|-$/g, "") || "image";
	return `/media/images/${name}-${encodeURIComponent(uid)}-${width}.avif`;
};
