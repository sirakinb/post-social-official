import { act, type ReactElement } from "react";
import { hydrateRoot, type Root } from "react-dom/client";
import { renderToString } from "react-dom/server";

// Loads a screen the way production does: the server draws it in UTC, then a browser in New
// York takes the page over. `errors` is what React reported while doing so: empty when the two
// agree, a mismatch (React error 418 on the live site) when the server wrote a time in its own
// zone. The browser also words a date with a time the way Safari does ("Dec 25 at 11:52 PM",
// where the server writes "Dec 25, 11:52 PM"), which is a mismatch even in the same zone.
// Call `unmount` when done.
export async function loadAcrossZones(ui: ReactElement) {
  const zone = process.env.TZ;
  const write = Date.prototype.toLocaleString;
  try {
    process.env.TZ = "UTC";
    const serverHtml = renderToString(ui);
    process.env.TZ = "America/New_York";
    Date.prototype.toLocaleString = function (this: Date, ...args: Parameters<typeof write>) {
      return write.apply(this, args).replace(/, (?=\d{1,2}:\d{2})/, " at ");
    } as typeof write;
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
    Date.prototype.toLocaleString = write;
    if (zone === undefined) delete process.env.TZ;
    else process.env.TZ = zone;
  }
}
