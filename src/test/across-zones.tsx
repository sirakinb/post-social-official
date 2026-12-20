import { act, type ReactElement } from "react";
import { hydrateRoot, type Root } from "react-dom/client";
import { renderToString } from "react-dom/server";

// Loads a screen the way production does: the server draws it in UTC, then a browser in New
// York takes the page over. `errors` is what React reported while doing so: empty when the two
// agree, a mismatch (React error 418 on the live site) when the server wrote a time in its own
// zone. Call `unmount` when done.
export async function loadAcrossZones(ui: ReactElement) {
  const zone = process.env.TZ;
  try {
    process.env.TZ = "UTC";
    const serverHtml = renderToString(ui);
    process.env.TZ = "America/New_York";
    const container = document.createElement("div");
    container.innerHTML = serverHtml;
    document.body.appendChild(container);
    const errors: unknown[] = [];
    let root: Root | null = null;
    await act(async () => {
      root = hydrateRoot(container, ui, { onRecoverableError: (error) => errors.push(error) });
    });
    const unmount = () => {
      act(() => root?.unmount());
      container.remove();
    };
    return { errors, container, serverHtml, unmount };
  } finally {
    if (zone === undefined) delete process.env.TZ;
    else process.env.TZ = zone;
  }
}
