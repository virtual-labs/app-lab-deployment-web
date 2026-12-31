import React from "react";
import { Marked } from "marked";

// Help: the User Guide (docs/user-guide.md) for signed-in users, or the short
// visitor guide (docs/visitor-guide.md) in the public view, which covers only
// what can be seen there. Both are copied into public/help/ at build time.
// They are our own files from the repository, so their HTML is shown as is.

const guideUrl = (name) => `${process.env.PUBLIC_URL || ""}/help/${name}`;
const DOCS_URL = "https://github.com/virtual-labs/app-lab-deployment-web/blob/main/docs/";

// Heading ids as GitHub makes them, so the guide's contents links work here.
const slug = (text) =>
  text
    .toLowerCase()
    .replace(/<[^>]+>/g, "")
    .replace(/[^\w\s-]/g, "")
    .trim()
    .replace(/\s/g, "-");

const marked = new Marked({
  gfm: true,
  renderer: {
    heading({ tokens, depth, text }) {
      return `<h${depth} id="${slug(text)}">${this.parser.parseInline(tokens)}</h${depth}>\n`;
    },
    link({ href, title, tokens }) {
      const label = this.parser.parseInline(tokens);
      const t = title ? ` title="${title}"` : "";
      if (href.startsWith("#")) return `<a href="${href}"${t}>${label}</a>`;
      // Other guides in docs/ open on GitHub.
      const url = /^\.?\/?[\w-]+\.md(#.*)?$/.test(href) ? DOCS_URL + href.replace(/^\.\//, "") : href;
      return `<a href="${url}"${t} target="_blank" rel="noreferrer">${label}</a>`;
    },
  },
});

function HelpPage({ publicView = false }) {
  const name = publicView ? "visitor-guide.md" : "user-guide.md";
  const [html, setHtml] = React.useState("");
  const [error, setError] = React.useState("");
  const scroller = React.useRef(null);

  React.useEffect(() => {
    fetch(guideUrl(name))
      .then((r) => {
        if (!r.ok || !(r.headers.get("content-type") || "").match(/markdown|text\/plain|octet-stream/)) {
          throw new Error("missing");
        }
        return r.text();
      })
      .then((md) => setHtml(marked.parse(md)))
      .catch(() => setError(`The guide couldn't be loaded. It is also in docs/${name} in the repository.`));
  }, [name]);

  // Contents links scroll this page instead of changing the address.
  const onClick = (e) => {
    const a = e.target.closest("a");
    if (!a) return;
    const href = a.getAttribute("href") || "";
    if (!href.startsWith("#")) return;
    e.preventDefault();
    const target = scroller.current?.querySelector(`[id="${CSS.escape(decodeURIComponent(href.slice(1)))}"]`);
    if (target) target.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  return (
    <div ref={scroller} className="flex flex-1 flex-col overflow-auto">
      <div className="px-6 pt-5 pb-12">
        {error && (
          <div role="status" className="vl-message warn">
            {error}
          </div>
        )}
        {!error && !html && <p className="page-sub">Loading the User Guide…</p>}
        {html && (
          // eslint-disable-next-line react/no-danger
          <article className="help-doc" onClick={onClick} dangerouslySetInnerHTML={{ __html: html }} />
        )}
      </div>
    </div>
  );
}

export default HelpPage;
