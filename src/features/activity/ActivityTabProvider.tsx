import { createContext, type ReactNode, useContext, useState } from "react";

import type { ActivityShow } from "./activity-line";
import { activityTabCookie } from "./activity-tab";

type SavedTab = {
	saved: ActivityShow;
	save: (show: ActivityShow) => void;
};

// Outside an ActivityTabProvider (unit tests of other features) every Card
// opens on All and a pick isn't saved.
const SavedTabContext = createContext<SavedTab>({
	saved: "all",
	save: () => {},
});

/**
 * Holds the tab the User picked last on any Card, starting from the cookie the
 * root route read (`readActivityTab`). A pick is saved in the cookie, so the
 * next server render starts from it.
 */
export function ActivityTabProvider({
	initial,
	children,
}: {
	initial: ActivityShow;
	children: ReactNode;
}) {
	const [saved, setSaved] = useState(initial);
	function save(next: ActivityShow) {
		// biome-ignore lint/suspicious/noDocumentCookie: the Cookie Store API isn't in every browser yet (as in ThemeProvider.tsx).
		document.cookie = activityTabCookie(next);
		setSaved(next);
	}
	return (
		<SavedTabContext.Provider value={{ saved, save }}>
			{children}
		</SavedTabContext.Provider>
	);
}

/** The tab selected on an open Card, at first the saved one, and what picks another. */
export function useActivityTab(): [ActivityShow, (show: ActivityShow) => void] {
	const { saved, save } = useContext(SavedTabContext);
	const [show, setShow] = useState(saved);
	return [
		show,
		(next) => {
			setShow(next);
			save(next);
		},
	];
}
