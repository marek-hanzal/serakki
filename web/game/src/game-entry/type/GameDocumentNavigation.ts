/** Physical document actions supplied by the browser entry, after product settlement. */
export interface GameDocumentNavigation {
	readonly returnToMyFn: () => void;
	readonly reloadFn: () => void;
}
