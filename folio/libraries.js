const pending = new Map();

export const embeddedJSON = value => `<script type="application/json" data-folio>${JSON.stringify(value).replace(/</g, "\\u003c")}</script>`;

export function browserLibrary(url, globalName, label) {
  if (!pending.has(url)) pending.set(url, new Promise((resolve, reject) => {
    const script = document.createElement("script");
    const fail = () => {
      clearTimeout(timer);
      script.remove();
      reject(new Error(`Could not load ${label}. Check your connection and try again.`));
    };
    const timer = setTimeout(fail, 30000);
    script.src = url;
    script.onerror = fail;
    script.onload = () => {
      clearTimeout(timer);
      if (!globalThis[globalName]) { fail(); return; }
      resolve(globalThis[globalName]);
    };
    document.head.append(script);
  }).catch(error => { pending.delete(url); throw error; }));
  return pending.get(url);
}
