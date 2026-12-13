const fs = require("node:fs"),
  esbuild = require("esbuild");
fs.mkdirSync("dist", { recursive: true });
esbuild.buildSync({
  entryPoints: ["app.jsx"],
  bundle: true,
  format: "esm",
  outfile: "dist/app.js",
  minify: true,
  legalComments: "external",
  define: { "process.env.NODE_ENV": '"production"' },
});
for (const file of [
  "pdfjs-dist/build/pdf.min.mjs",
  "pdfjs-dist/build/pdf.worker.min.mjs",
  "tesseract.js/dist/worker.min.js",
  "tesseract.js-core/tesseract-core-lstm.wasm.js",
  ...["chi_tra", "eng"].map(
    (k) =>
      "@tesseract.js-data/" + k + "/4.0.0_best_int/" + k + ".traineddata.gz",
  ),
])
  fs.copyFileSync("node_modules/" + file, "dist/" + file.split("/").pop());
