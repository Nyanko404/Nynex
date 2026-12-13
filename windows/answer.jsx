import hljs from "highlight.js/lib/common";
import React, { useEffect, useRef, memo } from "react";
import MarkdownIt from "markdown-it";
import DOMPurify from "dompurify";
import Chart from "chart.js/auto";
const md = new MarkdownIt({ html: false, breaks: true, linkify: true });
md.disable("image");
md.linkify.set({ fuzzyEmail: false });
const ticks = String.fromCharCode(96).repeat(3);
function normalize(s) {
  let fence = "",
    isTable = false,
    prev = "";
  const lines = s.replace(/\r\n/g, "\n").split("\n"),
    out = [];
  for (let i = 0; i < lines.length; i++) {
    const v = lines[i],
      t = v.trim();
    if (t.startsWith(ticks) || t.startsWith("~~~"))
      fence = fence ? (t.startsWith(fence) ? "" : fence) : t.slice(0, 3);
    if (!fence) {
      const divider = lines[i + 1]?.trim();
      const head =
        t.includes("|") &&
        divider?.includes("|") &&
        /^[|:\s-]+$/.test(divider) &&
        divider.includes("-");
      if ((head || (isTable && !t.includes("|"))) && prev) out.push("");
      isTable = head || (isTable && t.includes("|"));
      if (/^<svg\b/i.test(t)) out.push(ticks + "svg");
    }
    out.push(v);
    if (!fence && t.endsWith("</svg>")) out.push(ticks);
    prev = t;
  }
  return out.join("\n");
}
// 僅處理程式碼文字，限制大型區塊的解析成本；複製一律取原文。
function colorCode(node, source, label) {
  if (!source || source.length > 60000) return;
  const name = label.toLowerCase();
  const aliases = {
    "c++": "cpp",
    "c#": "csharp",
    svg: "xml",
    chart: "json",
    jsx: "javascript",
    tsx: "typescript",
    py: "python",
    sh: "bash",
  };
  let language = Object.hasOwn(aliases, name) ? aliases[name] : name;
  if (!name || name === "code") {
    if (/^\s*#\s*include\b|\bstd::/m.test(source)) language = "cpp";
    else if (
      /^\s*(?:async\s+)?def\s+\w+\(|^\s*from\s+\S+\s+import\b/m.test(source)
    )
      language = "python";
    else if (/^\s*(?:const|let|function)\s+\w+/m.test(source))
      language = "javascript";
    else if (/^\s*<svg\b/i.test(source)) language = "xml";
  }
  if (!language || !hljs.getLanguage(language)) return;
  try {
    const result = hljs.highlight(source, { language, ignoreIllegals: true });
    const fragment = DOMPurify.sanitize(result.value, {
      ALLOWED_TAGS: ["span"],
      ALLOWED_ATTR: ["class"],
      RETURN_DOM_FRAGMENT: true,
    });
    if (fragment.textContent === source) node.replaceChildren(fragment);
  } catch {
    node.textContent = source;
  }
}
function svgPreview(raw) {
  if (raw.length > 100000 || /<!DOCTYPE|<!ENTITY/i.test(raw)) return;
  const svg = DOMPurify.sanitize(raw, {
    USE_PROFILES: { svg: true },
    FORBID_TAGS: [
      "style",
      "image",
      "use",
      "foreignObject",
      "animate",
      "script",
      "set",
    ],
    FORBID_ATTR: ["href", "xlink:href", "style"],
    RETURN_DOM_FRAGMENT: true,
  }).firstElementChild;
  if (svg?.localName !== "svg" || svg.querySelectorAll("*").length > 800)
    return;
  for (const n of [svg, ...svg.querySelectorAll("*")])
    for (const a of Array.from(n.attributes))
      if (/url\s*\(/i.test(a.value) && !/^url\(#[\w-]+\)$/.test(a.value))
        n.removeAttribute(a.name);
  // 依向量圖原比例重新繪製，避免把預覽截圖放大。
  const vb = svg.viewBox.baseVal;
  const width = parseFloat(svg.getAttribute("width")),
    height = parseFloat(svg.getAttribute("height"));
  let ratio = width / height;
  if (
    !Number.isFinite(ratio) ||
    ratio <= 0 ||
    [svg.getAttribute("width"), svg.getAttribute("height")].some((v) =>
      v?.includes("%"),
    )
  )
    ratio = vb.width / vb.height;
  if (!Number.isFinite(ratio) || ratio <= 0) ratio = 1.5;
  if (!svg.hasAttribute("viewBox") && width > 0 && height > 0)
    svg.setAttribute("viewBox", [0, 0, width, height].join(" "));
  svg.setAttribute(
    "width",
    Math.max(1, Math.round(Math.min(2048, 2048 * ratio))),
  );
  svg.setAttribute(
    "height",
    Math.max(1, Math.round(Math.min(2048, 2048 / ratio))),
  );
  const im = new Image();
  im.src =
    "data:image/svg+xml;charset=utf-8," +
    encodeURIComponent(new XMLSerializer().serializeToString(svg));
  im.alt = "SVG 預覽";
  im.className = "svg-preview";
  im.onclick = () => {
    const dialog = document.createElement("dialog");
    dialog.append(im.cloneNode());
    dialog.onclick = () => dialog.close();
    dialog.onclose = () => dialog.remove();
    document.body.append(dialog);
    dialog.showModal();
  };
  return im;
}
function action(name, fn) {
  const b = document.createElement("button");
  b.textContent = name;
  b.onclick = fn;
  return b;
}
function copy(name, text) {
  return action(name, async (e) => {
    const el = e.currentTarget;
    await navigator.clipboard.writeText(text);
    el.textContent = "已複製";
    setTimeout(() => (el.textContent = name), 1200);
  });
}
export default memo(function Answer({ text }) {
  const box = useRef();
  useEffect(() => {
    const el = box.current,
      charts = [];
    el.innerHTML = DOMPurify.sanitize(md.render(normalize(text)), {
      FORBID_TAGS: ["img", "svg", "style", "form"],
    });
    el.querySelectorAll("a").forEach((a) => {
      const url = a.getAttribute("href") || "";
      if (!/^https?:\/\//i.test(url)) a.replaceWith(...a.childNodes);
      else a.title = url;
    });
    // 表格與逐列閱讀共用點擊處理。
    el.onclick = (e) => {
      const link = e.target.closest("a[href]");
      if (!link) return;
      e.preventDefault();
      window.desktop
        .invoke("open", link.href)
        .catch(() => window.dispatchEvent(new Event("web-open-error")));
    };
    for (const table of el.querySelectorAll("table")) {
      const shell = document.createElement("section"),
        wrap = document.createElement("div");
      shell.className = "tablebox";
      wrap.className = "table-scroll";
      const data = Array.from(table.rows, (r) =>
        Array.from(r.cells, (c) => c.innerText),
      );
      const cards = document.createElement("div");
      cards.hidden = true;
      for (const [index, row] of data.slice(1).entries()) {
        const line = document.createElement("article");
        row.forEach((v, k) => {
          const p = document.createElement("p"),
            key = document.createElement("b");
          key.textContent = data[0][k] + "　";
          p.append(
            key,
            ...Array.from(table.rows[index + 1].cells[k].childNodes, (n) =>
              n.cloneNode(true),
            ),
          );
          line.append(p);
        });
        cards.append(line);
      }
      const toggle = action("逐列閱讀", () => {
        cards.hidden = !cards.hidden;
        wrap.hidden = !cards.hidden;
        toggle.textContent = cards.hidden ? "逐列閱讀" : "返回表格";
      });
      table.before(shell);
      wrap.append(table);
      shell.append(
        toggle,
        copy("複製表格", data.map((r) => r.join("\t")).join("\n")),
        wrap,
        cards,
      );
    }
    for (const pre of el.querySelectorAll("pre")) {
      const code = pre.querySelector("code"),
        lang = code.className.replace("language-", ""),
        source = code.textContent,
        raw = source.trim();
      colorCode(code, source, lang);
      const shell = document.createElement("section");
      shell.className = "codebox";
      const tools = document.createElement("header");
      tools.append(lang || "程式碼", copy("複製", source.replace(/\n$/, "")));
      pre.before(shell);
      shell.append(tools, pre);
      try {
        if (
          (lang === "svg" || raw.startsWith("<svg")) &&
          raw.includes("</svg>")
        ) {
          const img = svgPreview(raw);
          if (img) {
            shell.prepend(img);
            const download = action("下載 PNG", async () => {
              download.disabled = true;
              try {
                await img.decode();
                const canvas = document.createElement("canvas");
                canvas.width = img.naturalWidth;
                canvas.height = img.naturalHeight;
                canvas.getContext("2d").drawImage(img, 0, 0);
                const blob = await new Promise((resolve) =>
                  canvas.toBlob(resolve, "image/png"),
                );
                if (
                  await window.desktop.invoke(
                    "savePng",
                    new Uint8Array(await blob.arrayBuffer()),
                  )
                )
                  download.textContent = "已儲存";
              } catch {
                download.textContent = "儲存失敗";
              } finally {
                download.disabled = false;
                setTimeout(() => (download.textContent = "下載 PNG"), 1800);
              }
            });
            tools.append(download);
            pre.hidden = true;
          }
        } else if (lang === "chart") {
          const { type, labels, values, title } = JSON.parse(raw);
          if (
            ["bar", "line", "pie"].includes(type) &&
            Array.isArray(labels) &&
            Array.isArray(values) &&
            labels.length === values.length &&
            values.every(Number.isFinite) &&
            values.length <= 100
          ) {
            const canvas = document.createElement("canvas");
            shell.prepend(canvas);
            charts.push(
              new Chart(canvas, {
                type,
                data: {
                  labels,
                  datasets: [
                    {
                      label: title || "數值",
                      data: values,
                      borderColor: "#e178a4",
                      backgroundColor: [
                        "#de729e",
                        "#669dbc",
                        "#83b7a2",
                        "#c9a260",
                        "#a58ec7",
                      ],
                    },
                  ],
                },
                options: { animation: false },
              }),
            );
            pre.hidden = true;
          }
        }
      } catch {}
      if (pre.hidden) {
        const toggle = action("查看原始碼", () => {
          pre.hidden = !pre.hidden;
          toggle.textContent = pre.hidden ? "查看原始碼" : "收合原始碼";
        });
        tools.append(toggle);
      }
    }
    return () => charts.forEach((c) => c.destroy());
  }, [text]);
  return <div className="markdown" ref={box} />;
});
