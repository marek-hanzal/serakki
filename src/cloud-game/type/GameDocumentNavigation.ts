/** Cloud route actions retain typed navigation after product settlement. */
export interface GameDocumentNavigation {
	readonly returnToMyFn: () => void | Promise<void>;
	readonly reloadFn: () => void;
}
