import {
	type ComponentType,
	startTransition,
	useEffect,
	useState,
	useSyncExternalStore,
} from "react";

/** The component once loaded, "failed" if it can't be, like offline. */
type Loaded<Props> = ComponentType<Props> | "failed" | undefined;

/**
 * A component whose code loads apart from the page's, once for all who use it.
 * Unlike with React's `lazy`, whoever shows it decides what is there until
 * then, and once loaded it shows at once: replacing the fallback of a
 * `Suspense` can take React 300 ms.
 */
export interface LoadedOnce<Props> {
	current: () => Loaded<Props>;
	/** Starts loading, unless that was done. Done when it ends, well or not. */
	load: () => Promise<void>;
	/** Loads too, and says when `current` has changed. */
	subscribe: (listener: () => void) => () => void;
}

/**
 * It fails for good only if something was waiting to show it, so that what
 * shows instead isn't replaced while the User types in it. Loaded ahead, a
 * failure is forgotten, and the first to need it tries again.
 */
export function loadOnce<Props>(
	importIt: () => Promise<{ default: ComponentType<Props> }>,
): LoadedOnce<Props> {
	let current: Loaded<Props>;
	let loading: Promise<void> | undefined;
	const listeners = new Set<() => void>();

	function load() {
		loading ??= importIt()
			.then(
				(module) => {
					current = module.default;
				},
				() => {
					if (listeners.size > 0) current = "failed";
					else loading = undefined;
				},
			)
			.then(() => {
				for (const listener of listeners) listener();
			});
		return loading;
	}

	return {
		current: () => current,
		load,
		subscribe(listener) {
			listeners.add(listener);
			void load();
			return () => listeners.delete(listener);
		},
	};
}

/** What there is of it now. Loads it if need be. */
export function useLoaded<Props>(loadable: LoadedOnce<Props>): Loaded<Props> {
	const [loaded, setLoaded] = useState(() => loadable.current());
	useEffect(() => {
		// Not `useSyncExternalStore`: a list of long comments takes a while to
		// format, and in a transition the page stays quick meanwhile.
		const update = () =>
			startTransition(() => setLoaded(() => loadable.current()));
		// It may have loaded since the first render.
		if (loadable.current()) return update();
		return loadable.subscribe(update);
	}, [loadable]);
	return loaded;
}

/** False on the server, and while hydrating a page from it. */
export function useHydrated(): boolean {
	return useSyncExternalStore(
		() => () => {},
		() => true,
		() => false,
	);
}

/**
 * Runs `task` once the browser has nothing else to do; gives a function that
 * calls it off. Safari has no `requestIdleCallback`: there it is a moment later.
 */
export function whenIdle(task: () => void): () => void {
	if (typeof requestIdleCallback === "function") {
		const id = requestIdleCallback(() => task());
		return () => cancelIdleCallback(id);
	}
	const id = setTimeout(task, 200);
	return () => clearTimeout(id);
}
