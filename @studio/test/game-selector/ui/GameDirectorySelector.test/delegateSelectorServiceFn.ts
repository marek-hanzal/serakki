/** The process host is installed once; each test supplies its own service objects. */
export const delegateSelectorServiceFn = <Service extends object>(
	fallback: Service,
	readCaseFn: () => Service | undefined,
): Service =>
	new Proxy(
		{
			...fallback,
		},
		{
			get: (target, key) => Reflect.get(readCaseFn() ?? target, key),
		},
	);
