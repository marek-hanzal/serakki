export namespace readProjectResourceUrlFn {
	export interface Props {
		readonly apiBaseUrl: string;
		readonly projectId: string;
		readonly resourceUid: string;
		readonly version: string;
		readonly body?: "pack";
	}
}

/** The resource version gives every replacement a distinct renderer URL identity. */
export const readProjectResourceUrlFn = ({
	apiBaseUrl,
	projectId,
	resourceUid,
	version,
	body,
}: readProjectResourceUrlFn.Props): string =>
	`${apiBaseUrl}/media/studio?${new URLSearchParams({
		projectId: JSON.stringify(projectId),
		resourceUid: JSON.stringify(resourceUid),
		version,
		...(body === undefined
			? {}
			: {
					body,
				}),
	})}`;
