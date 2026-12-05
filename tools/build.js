// Build step for the portfolio. Run from the repo root:  node tools/build.js
//
// 1. Static content: writes every card, story and case study from the page's own
//    data (DATA, CASES, KIT, CERTS, LINKS in index.html) into the HTML itself, so
//    crawlers, link previews and recruiter tools that do not run JavaScript still
//    read the full page. The page script replaces this with the interactive
//    version on load, so visitors see no difference.
// 2. Resume PDFs: prints resume.html to Harshit_Shroff_Resume.pdf (public, linked
//    from the portfolio) and, if private/phone.txt exists, a second copy with the
//    phone number in private/ (git ignored, for applications only). Both must be
//    exactly one A4 page or the build fails.
//
// Needs Node.js and Google Chrome (or Microsoft Edge).

const fs = require("fs");
const path = require("path");
const vm = require("vm");
const os = require("os");
const { execFileSync } = require("child_process");
const { pathToFileURL } = require("url");

const ROOT = path.resolve(__dirname, "..");
const INDEX = path.join(ROOT, "index.html");
const RESUME = path.join(ROOT, "resume.html");
const PRIVATE = path.join(ROOT, "private");

const esc = s => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/* ---------- 1. Static content ---------- */
let html = fs.readFileSync(INDEX, "utf8");
const script = html.slice(html.indexOf("const PROFILE"), html.indexOf("/* ===== Helpers"));
const casesSrc = html.slice(html.indexOf("const CASES = ["), html.indexOf("const cg = "));
if (!script || !casesSrc) throw new Error("Could not find the page data in index.html");
const { DATA, KIT, CERTS, LINKS, CASES } = vm.runInNewContext(script + casesSrc + ";({ DATA, KIT, CERTS, LINKS, CASES })");

const list = items => items.length ? `<ul>${items.map(x => `<li>${esc(x)}</li>`).join("")}</ul>` : "";
const link = l => l ? `<p><a href="${esc(l.href)}">${esc(l.label || "Open project")}</a></p>` : "";

const story = d => `<article><h4>${esc(d.title)}</h4><p>${esc([d.org, d.when].filter(Boolean).join(", "))}</p>${d.res ? `<p><b>${esc(d.res)}</b></p>` : ""}<p>${esc(d.story)}</p>${list(d.points)}</article>`;

const blocks = {
  jbox: [["Work", DATA.work], ["Leadership", DATA.leadership], ["Education", DATA.education]]
    .map(([h, items]) => `<h3>${h}</h3>${items.map(story).join("")}`).join(""),

  built: (() => {
    let out = "", last;
    DATA.built.forEach((d, i) => {
      if (i === 0 || d.group !== last) out += `<h3>${esc(d.group || "Standalone builds")}</h3>`;
      last = d.group;
      out += `<article><h4>${esc(d.title)}</h4><p>${esc(d.org)}. ${esc(d.when)}. Status: ${esc(d.status[1])}.</p><p>${esc(d.story)}</p>${list(d.points)}${link(d.link)}</article>`;
    });
    return out;
  })(),

  // case study sections hold the page's own fixed markup (bold labels), inserted as written
  cgrid: CASES.map(c => `<article><h3>${esc(c.title)} case study</h3><p>${esc(c.tag)}. ${esc(c.res.tag)}.</p><p><b>${esc(c.q)}</b></p><p>${esc(c.lead)}</p>` +
    `<ul>${c.meta.map(m => `<li>${esc(m[0])}: ${esc(m[1])}</li>`).join("")}</ul>` +
    c.sections.map(([h, kind, v]) => `<h4>${esc(h)}</h4>` + (kind === "p" ? `<p>${esc(v)}</p>` : `<ul>${v.map(x => `<li>${x}</li>`).join("")}</ul>`)).join("") +
    `<h4>Where it stands</h4><ul>${c.outcome.map(o => `<li>${esc(o[0])}: ${esc(o[1])}</li>`).join("")}</ul>${link(c.link)}</article>`).join(""),

  kit: KIT.map((k, i) => `<article><h3>Step ${i + 1}: ${esc(k.stage)}</h3><p>${esc(k.line)}</p><ul>${k.tools.map(([n, , p]) => `<li>${esc(n)}${p ? `, used in ${esc(p)}` : ""}</li>`).join("")}</ul><p>${esc(k.skills.join(", "))}</p></article>`).join(""),

  certFeat: CERTS.map(c => `<article><h3>${esc(c.title)}</h3><p>${esc(c.iss)}</p><p>${esc(c.desc)}</p>${c.verify ? `<p><a href="${esc(c.verify)}">${esc(c.vlabel || "Verify")}</a></p>` : ""}</article>`).join(""),

  links: `<ul>${LINKS.map(l => l.copy ? `<li>${esc(l.label)}: <a href="mailto:${esc(l.copy)}">${esc(l.copy)}</a></li>`
    : l.acts ? `<li>${esc(l.label)}: ${l.acts.map(([t, u]) => `<a href="${esc(u)}">${esc(t)}</a>`).join(", ")}</li>`
    : l.href ? `<li>${esc(l.label)}: <a href="${esc(l.href)}">${esc(l.sub)}</a></li>` : "").join("")}</ul>`
};

for (const [id, body] of Object.entries(blocks)) {
  const open = `<!--s:${id}-->`, close = `<!--/s:${id}-->`, wrapped = `${open}<div class="static">${body}</div>${close}`;
  if (html.includes(open)) {
    html = html.slice(0, html.indexOf(open)) + wrapped + html.slice(html.indexOf(close) + close.length);
  } else {
    // first run: the container is empty, e.g. <div class="jbox" id="jbox"></div>
    const re = id === "built" ? /(data-list="built"[^>]*>)(<\/div>)/ : new RegExp(`(id="${id}"[^>]*>)(</div>)`);
    if (!re.test(html)) throw new Error(`Container for ${id} not found or not empty`);
    html = html.replace(re, `$1${wrapped}$2`);
  }
}
fs.writeFileSync(INDEX, html);
console.log("Static content written for:", Object.keys(blocks).join(", "));

/* ---------- 2. Resume PDFs ---------- */
const browser = [
  "C:/Program Files/Google/Chrome/Application/chrome.exe",
  "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
  "C:/Program Files/Microsoft/Edge/Application/msedge.exe"
].find(p => fs.existsSync(p));
if (!browser) { console.log("No Edge or Chrome found: PDFs not built."); process.exit(0); }

const printPdf = (src, out) => {
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), "pdfprint-"));
  execFileSync(browser, ["--headless", "--disable-gpu", "--no-first-run", `--user-data-dir=${profile}`,
    "--no-pdf-header-footer", "--virtual-time-budget=10000", `--print-to-pdf=${out}`,
    pathToFileURL(src).href], { stdio: "ignore", timeout: 120000 });
  if (!fs.existsSync(out)) throw new Error("The browser did not write " + out);
  const pages = (fs.readFileSync(out, "latin1").match(/\/Type\s*\/Page(?![s\w])/g) || []).length;
  if (pages !== 1) throw new Error(`${path.basename(out)} has ${pages} pages, expected exactly 1`);
  console.log(`${path.relative(ROOT, out)}: 1 page, ${Math.round(fs.statSync(out).size / 1024)} KB`);
};

printPdf(RESUME, path.join(ROOT, "Harshit_Shroff_Resume.pdf"));

const phoneFile = path.join(PRIVATE, "phone.txt");
if (fs.existsSync(phoneFile)) {
  const phone = fs.readFileSync(phoneFile, "utf8").trim();
  const src = fs.readFileSync(RESUME, "utf8");
  const marker = '<div class="contact">';
  if (!src.includes(marker)) throw new Error("Contact line not found in resume.html");
  const tmp = path.join(PRIVATE, "resume-with-phone.html");
  // fonts and links resolve the same as the public copy
  fs.writeFileSync(tmp, src.replace(marker, `${marker}${esc(phone)} | `).replace("<head>", `<head>\n<base href="${pathToFileURL(ROOT).href}/">`));
  printPdf(tmp, path.join(PRIVATE, "Harshit_Shroff_Resume_with_phone.pdf"));
  fs.unlinkSync(tmp);
} else {
  console.log("private/phone.txt not found: skipped the copy with the phone number.");
}
