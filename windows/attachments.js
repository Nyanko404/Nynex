import { unzipSync, strFromU8 } from "fflate";
import { createWorker } from "tesseract.js";
let worker;
const base = new URL("dist/", location.href).href;
async function ocr(img) {
  worker ??= createWorker(["chi_tra", "eng"], 1, {
    workerPath: base + "worker.min.js",
    corePath: base + "tesseract-core-lstm.wasm.js",
    langPath: base,
    workerBlobURL: false,
    cacheMethod: "none",
  });
  try {
    return (await (await worker).recognize(img)).data.text.trim();
  } catch (e) {
    worker = undefined;
    throw e;
  }
}
export async function photo(file, width = 1600) {
  const img = await createImageBitmap(file),
    c = document.createElement("canvas"),
    ratio = Math.min(1, width / Math.max(img.width, img.height));
  c.width = Math.max(1, img.width * ratio);
  c.height = Math.max(1, img.height * ratio);
  const ctx = c.getContext("2d");
  ctx.fillStyle = "white";
  ctx.fillRect(0, 0, c.width, c.height);
  ctx.drawImage(img, 0, 0, c.width, c.height);
  img.close();
  return c.toDataURL("image/jpeg", 0.87);
}
export async function extract(file, vision) {
  if (file.size > 20 * 1024 * 1024) throw Error("單檔上限 20 MB");
  const name = file.name;
  let text = "",
    image;
  if (file.type.startsWith("image/")) {
    const data = await photo(file);
    if (vision) image = data;
    else text = await ocr(data);
  } else if (/\.pdf$/i.test(name)) {
    const pdf = await import(base + "pdf.min.mjs");
    pdf.GlobalWorkerOptions.workerSrc = base + "pdf.worker.min.mjs";
    const doc = await pdf.getDocument({
      data: await file.arrayBuffer(),
      isEvalSupported: false,
      useSystemFonts: true,
    }).promise;
    try {
      for (
        let i = 1;
        i <= Math.min(30, doc.numPages) && text.length < 24000;
        i++
      ) {
        const page = await doc.getPage(i);
        let line = (await page.getTextContent()).items
          .map((x) => x.str + (x.hasEOL ? "\n" : " "))
          .join("")
          .trim();
        if (!line) {
          const viewport = page.getViewport({
            scale: Math.min(
              2,
              1700 /
                Math.max(
                  ...page.getViewport({ scale: 1 }).viewBox.map(Math.abs),
                  1,
                ),
            ),
          });
          const c = document.createElement("canvas");
          c.width = viewport.width;
          c.height = viewport.height;
          await page.render({ canvasContext: c.getContext("2d"), viewport })
            .promise;
          line = await ocr(c);
        }
        text += line + "\n";
      }
      if (doc.numPages > 30) text += "\n（僅解析前 30 頁）";
    } finally {
      await doc.destroy();
    }
  } else if (/\.(docx|pptx|xlsx)$/i.test(name)) {
    let total = 0;
    const parts = unzipSync(new Uint8Array(await file.arrayBuffer()), {
      filter: (f) => {
        if (
          !/^(word\/document|ppt\/slides\/slide\d+|xl\/(sharedStrings|worksheets\/sheet\d+))\.xml$/.test(
            f.name,
          )
        )
          return false;
        total += f.originalSize;
        if (total > 24000000) throw Error("文件展開後過大");
        return true;
      },
    });
    const xml = (k) =>
      new DOMParser().parseFromString(strFromU8(parts[k]), "application/xml");
    const items = (node, t) => Array.from(node.getElementsByTagNameNS("*", t));
    const ss = "xl/sharedStrings.xml";
    const strings = parts[ss]
      ? items(xml(ss), "si").map((v) => v.textContent)
      : [];
    for (const k of Object.keys(parts).sort((a, b) =>
      a.localeCompare(b, "en", { numeric: true }),
    )) {
      if (k === ss) continue;
      const data = xml(k);
      text +=
        (k.startsWith("xl/")
          ? items(data, "row").map((r) =>
              items(r, "c")
                .map((c) =>
                  c.getAttribute("t") === "s"
                    ? strings[+c.textContent]
                    : c.textContent,
                )
                .join("\t"),
            )
          : items(data, "p").map((r) =>
              items(r, "t")
                .map((c) => c.textContent)
                .join(""),
            )
        ).join("\n") + "\n";
    }
  } else if (
    /\.(txt|md|csv|tsv|json|xml|yaml|py|js|ts|html|css|log|cpp|java|c|rs|sql)$/i.test(
      name,
    )
  )
    text = await file.text();
  else throw Error("支援圖片、PDF、DOCX、PPTX、XLSX 和文字檔");
  if (!image && !text.trim())
    throw Error("讀不到文字。圖片可改用視覺模型傳送原圖。");
  return {
    name,
    text:
      text.length > 24000
        ? text.slice(0, 24000) + "\n（截取前 24000 字）"
        : text,
    image,
  };
}
