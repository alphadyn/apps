import {
  config
} from "./supabase-config.js";

const SESSION_KEY = "folio.session.v1";
export const MAX_BYTES = 5 * 1024 * 1024;
export const kinds = {
  folder: "Folder",
  document: "Document",
  spreadsheet: "Spreadsheet",
  presentation: "Presentation",
  pdf: "PDF",
  iwork: "Apple iWork file",
  text: "Text file",
  image: "Image",
  svg: "SVG design"
};

export function validFontName(value) {
  return value.length > 0 && value.length <= 120 && /^[\p{L}\p{N} ._+()&'-]+$/u.test(value);
}

export function sanitizeHTML(source) {
  const parsed = new DOMParser().parseFromString(source, "text/html");
  const allowed = new Set(["P", "BR", "B", "STRONG", "I", "EM", "U", "S", "H1", "H2", "H3", "UL", "OL", "LI", "BLOCKQUOTE", "PRE", "CODE", "DIV", "FIGURE", "IMG"]);
  const clean = document.createElement("div");

  function copy(parent, target) {
    for (const node of parent.childNodes) {
      if (node.nodeType === Node.TEXT_NODE) target.append(document.createTextNode(node.textContent));
      else if (node.nodeType === Node.ELEMENT_NODE) {
        const tag = node.tagName.toUpperCase();
        if (["SCRIPT", "STYLE", "IFRAME", "OBJECT", "TEMPLATE", "SVG", "MATH"].includes(tag)) continue;
        let element;
        if (tag === "SPAN" || tag === "FONT") {
          let family = (tag === "FONT" ? node.getAttribute("face") : node.style.fontFamily)?.trim();
          if (tag === "SPAN" && family && ['"', "'"].includes(family[0]) && family.endsWith(family[0])) family = family.slice(1, -1);
          const legacySizes = { 1: "8pt", 2: "10pt", 3: "12pt", 4: "14pt", 5: "18pt", 6: "24pt", 7: "36pt" };
          const size = tag === "FONT" ? legacySizes[node.getAttribute("size")] : node.style.fontSize;
          const sizeMatch = /^(\d+(?:\.\d+)?)(px|pt)$/.exec(size || "");
          const span = document.createElement("span");
          if (family && validFontName(family)) span.style.fontFamily = `"${family}"`;
          if (sizeMatch && Number(sizeMatch[1]) >= 6 && Number(sizeMatch[1]) <= 144) span.style.fontSize = size;
          element = span;
        } else if (tag === "STRIKE") {
          element = document.createElement("s");
        } else {
          element = allowed.has(tag) ? document.createElement(tag.toLowerCase()) : document.createDocumentFragment();
        }
        if (tag === "IMG" && element instanceof HTMLImageElement) {
          const src = node.getAttribute("src") || "";
          if (/^data:image\/(?:png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=\r\n]+$/.test(src)) element.setAttribute("src", src);
          const alt = node.getAttribute("alt") || "";
          element.setAttribute("alt", alt.slice(0, 500));
          const width = /^(-?\d+(?:\.\d+)?)pt$/.exec(node.style.width);
          const height = /^(-?\d+(?:\.\d+)?)pt$/.exec(node.style.height);
          if (width && Number(width[1]) >= 1 && Number(width[1]) <= 1440) element.style.width = node.style.width;
          if (height && Number(height[1]) >= 1 && Number(height[1]) <= 1440) element.style.height = node.style.height;
        }
        if (tag === "FIGURE" && element instanceof HTMLElement) {
          const margin = /^(-?\d+(?:\.\d+)?)pt$/.exec(node.style.marginLeft);
          if (margin && Number(margin[1]) >= -144 && Number(margin[1]) <= 1440) element.style.marginLeft = node.style.marginLeft;
          const top = /^(-?\d+(?:\.\d+)?)pt$/.exec(node.style.marginTop);
          if (top && Number(top[1]) >= -144 && Number(top[1]) <= 1440) element.style.marginTop = node.style.marginTop;
        }
        if (element instanceof HTMLElement) {
          const color = /^rgb\(\s*(\d{1,3}),\s*(\d{1,3}),\s*(\d{1,3})\s*\)$/.exec(node.style.color);
          const wideColor = /^color\(display-p3\s+(0(?:\.\d+)?|1(?:\.0+)?)\s+(0(?:\.\d+)?|1(?:\.0+)?)\s+(0(?:\.\d+)?|1(?:\.0+)?)(?:\s*\/\s*(0(?:\.\d+)?|1(?:\.0+)?))?\)$/.exec(node.style.color);
          const alphaColor = /^rgba\(\s*(\d{1,3}),\s*(\d{1,3}),\s*(\d{1,3}),\s*(0(?:\.\d+)?|1(?:\.0+)?)\s*\)$/.exec(node.style.color);
          if (color && color.slice(1).every(value => Number(value) <= 255)) element.style.color = node.style.color;
          if (wideColor || (alphaColor && alphaColor.slice(1, 4).every(value => Number(value) <= 255))) element.style.color = node.style.color;
          if (["uppercase", "lowercase", "capitalize"].includes(node.style.textTransform)) element.style.textTransform = node.style.textTransform;
          if (["SPAN", "FONT"].includes(tag) && /^(?:normal|bold|[1-9]00)$/.test(node.style.fontWeight)) element.style.fontWeight = node.style.fontWeight;
          if (["P", "H1", "H2", "H3", "LI", "DIV"].includes(tag)) {
            for (const property of ["fontSize", "marginTop", "marginBottom", "marginLeft", "marginRight", "textIndent"]) {
              const match = /^(-?\d+(?:\.\d+)?)(pt|px)$/.exec(node.style[property]);
              if (match && Number(match[1]) >= (property === "textIndent" ? -144 : 0) && Number(match[1]) <= 288 && (property !== "fontSize" || Number(match[1]) >= 6)) element.style[property] = node.style[property];
            }
            const lineHeight = Number(node.style.lineHeight);
            if (node.style.lineHeight && Number.isFinite(lineHeight) && lineHeight >= .6 && lineHeight <= 4) element.style.lineHeight = node.style.lineHeight;
            if (["normal", "bold"].includes(node.style.fontWeight)) element.style.fontWeight = node.style.fontWeight;
            if (["left", "right", "center", "justify", "start"].includes(node.style.textAlign)) element.style.textAlign = node.style.textAlign;
            if (node.style.whiteSpace === "pre-wrap") element.style.whiteSpace = "pre-wrap";
          }
          if (tag === "DIV" && node.getAttribute("data-folio-page") === "true") {
            const width = /^(\d+(?:\.\d+)?)pt$/.exec(node.style.maxWidth);
            const padding = ["paddingTop", "paddingRight", "paddingBottom", "paddingLeft"].map(property => /^(\d+(?:\.\d+)?)pt$/.exec(node.style[property]));
            if (width && Number(width[1]) >= 200 && Number(width[1]) <= 1440 && padding.every(value => value && Number(value[1]) <= 288)) {
              element.dataset.folioPage = "true";
              element.style.maxWidth = node.style.maxWidth;
              for (const property of ["paddingTop", "paddingRight", "paddingBottom", "paddingLeft"]) element.style[property] = node.style[property];
            }
          }
          if (["SPAN", "FONT"].includes(tag) && !element.hasAttribute("style")) element = document.createDocumentFragment();
        }
        copy(node, element);
        target.append(element);
      }
    }
  }
  copy(parsed.body, clean);
  return clean.innerHTML;
}

export function svgURL(source) {
  const parsed = new DOMParser().parseFromString(source, "image/svg+xml");
  if (parsed.querySelector("parsererror") || parsed.documentElement.localName !== "svg" || parsed.documentElement.namespaceURI !== "http://www.w3.org/2000/svg") {
    throw new Error("This design is not valid SVG. Fix the source before saving.");
  }
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(source)}`;
}

export function imageURL(entry) {
  if (entry.kind === "svg") return svgURL(entry.content);
  if (!/^data:image\/(?:png|jpeg);base64,[A-Za-z0-9+/=\r\n]+$/.test(entry.content)) {
    throw new Error("This image has an unsupported or invalid format.");
  }
  return entry.content;
}

export class Client {
  session = null;
  configured = Boolean(config.url && config.key);
  refreshing = null;

  restore() {
    const stored = sessionStorage.getItem(SESSION_KEY);
    if (!stored) return;
    try {
      const session = JSON.parse(stored);
      if (!session.access_token || !session.refresh_token || !session.user?.id) throw new Error("Invalid saved session");
      this.session = session;
    } catch (error) {
      sessionStorage.removeItem(SESSION_KEY);
      throw new Error(`Your saved login could not be restored. Please log in again. ${error.message}`);
    }
  }

  store(session) {
    sessionStorage.setItem(SESSION_KEY, JSON.stringify(session));
    this.session = session;
  }

  async request(path, {
    method = "GET",
    body,
    auth = true,
    retry = true,
    headers = {}
  } = {}) {
    if (!this.configured) throw new Error("Connect Supabase first. See the setup guide on the login screen.");
    if (auth && !this.session) throw new Error("Please log in to continue.");
    const response = await fetch(`${config.url.replace(/\/$/, "")}${path}`, {
      method,
      signal: AbortSignal.timeout(30000),
      headers: {
        apikey: config.key,
        Authorization: `Bearer ${auth ? this.session.access_token : config.key}`,
        "Content-Type": "application/json",
        ...headers
      },
      ...(body === undefined ? {} : {
        body: JSON.stringify(body)
      }),
    });
    if (response.status === 401 && auth && retry) {
      await this.refresh();
      return this.request(path, {
        method,
        body,
        auth,
        retry: false,
        headers
      });
    }
    const text = await response.text();
    let data;
    try {
      data = text ? JSON.parse(text) : null;
    } catch {
      throw new Error(`Server returned an unreadable response (HTTP ${response.status}).`);
    }
    if (!response.ok) throw new Error(data?.msg || data?.message || data?.error_description || `Request failed (HTTP ${response.status}).`);
    return data;
  }

  async refresh() {
    if (!this.refreshing) {
      this.refreshing = this.request("/auth/v1/token?grant_type=refresh_token", {
        method: "POST",
        auth: false,
        body: {
          refresh_token: this.session.refresh_token
        },
      }).then(session => this.store(session)).finally(() => {
        this.refreshing = null;
      });
    }
    return this.refreshing;
  }

  async login(email, password, signup = false) {
    const session = await this.request(signup ? "/auth/v1/signup" : "/auth/v1/token?grant_type=password", {
      auth: false,
      method: "POST",
      body: {
        email,
        password
      },
    });
    if (!session.access_token) return false;
    this.store(session);
    return true;
  }

  async logout() {
    if (this.session) await this.request("/auth/v1/logout", {
      method: "POST"
    });
    sessionStorage.removeItem(SESSION_KEY);
    this.session = null;
  }

  rpc(name, body = {}) {
    return this.request(`/rest/v1/rpc/folio_${name}`, {
      method: "POST",
      body
    });
  }
  spaces() {
    return this.request("/rest/v1/folio_spaces?select=*&order=name");
  }
  async entries(space) {
    const result = [];
    for (let offset = 0;; offset += 200) {
      const page = await this.request(`/rest/v1/folio_entries?space_id=eq.${space}&select=*&order=id&limit=200&offset=${offset}`);
      result.push(...page);
      if (page.length < 200) return result;
    }
  }
  create(entry) {
    return this.request("/rest/v1/folio_entries", {
      method: "POST",
      body: entry,
      headers: {
        Prefer: "return=representation"
      }
    }).then(rows => rows[0]);
  }
  async save(entry, patch) {
    const rows = await this.request(`/rest/v1/folio_entries?id=eq.${entry.id}&revision=eq.${entry.revision}`, {
      method: "PATCH",
      body: patch,
      headers: {
        Prefer: "return=representation"
      },
    });
    if (!rows.length) throw new Error("CONFLICT");
    return rows[0];
  }
  async remove(entry) {
    const rows = await this.request(`/rest/v1/folio_entries?id=eq.${entry.id}&revision=eq.${entry.revision}`, {
      method: "DELETE",
      headers: {
        Prefer: "return=representation"
      },
    });
    if (!rows.length) throw new Error("CONFLICT");
  }
}
