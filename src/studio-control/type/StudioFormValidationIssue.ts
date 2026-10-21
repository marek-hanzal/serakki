export interface StudioFormValidationIssue {
	readonly message: string;
	readonly path: ReadonlyArray<PropertyKey>;
}
