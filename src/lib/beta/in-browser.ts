import { useSyncExternalStore } from "react";

const never = () => () => {};

// False on the server and while the browser takes over the server's page, true right after.
// Anything only the browser knows (the person's time zone, above all) is drawn behind this, so
// both passes produce the same page. A time written in the server's zone doesn't match the
// browser's, and React reports that as error 418.
export const useInBrowser = () => useSyncExternalStore(never, () => true, () => false);
