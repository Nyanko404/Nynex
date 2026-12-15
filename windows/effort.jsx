import React, { useState, useLayoutEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { RotateCcw, Zap, ChevronRight } from "lucide-react";
import { names, key, levels, presets, plan } from "./effort.cjs";
export function Effort({
  provider,
  model,
  cfg,
  config,
  models,
  close,
  anchor,
}) {
  const options = levels(provider?.url, model, provider?.efforts),
    choices = presets,
    id = key(provider?.id, model);
  const { value, native, cap } = plan(
    provider?.url,
    model,
    cfg.efforts?.[id],
    { 省量: 768, 平衡: 1536, 完整: 3072 }[cfg.usage],
    provider?.efforts,
  );
  const ready = options.length > 1,
    step = Math.max(0, choices.indexOf(value));
  const [pos, move] = useState({ visibility: "hidden" }),
    panel = useRef();
  function select(v) {
    config({ efforts: { ...cfg.efforts, [id]: v } });
  }
  useLayoutEffect(() => {
    const node = panel.current;
    function place() {
      const rect = anchor.getBoundingClientRect(),
        w = node.offsetWidth,
        h = node.offsetHeight;
      // 優先避開草稿；空間不足時覆蓋次要工具列，保留主輸入區。
      const below = anchor.closest(".landing")?.getBoundingClientRect().bottom;
      const input = anchor.closest(".composer").getBoundingClientRect();

      const top =
        below && below + h + 16 < innerHeight
          ? below + 9
          : below && input.bottom + h + 14 < innerHeight
            ? Math.min(below + 9, innerHeight - h - 8)
            : !below && input.top > h + 54
              ? input.top - h - 8
              : rect.top > h + 54
                ? rect.top - h - 10
                : Math.min(innerHeight - h - 10, rect.bottom + 10);
      move({
        top: Math.max(42, top),
        left: Math.max(
          10,
          Math.min(innerWidth - w - 10, rect.left + rect.width / 2 - w / 2),
        ),
      });
    }
    place();
    addEventListener("resize", place);
    const observer = new ResizeObserver(place);
    observer.observe(node);
    observer.observe(anchor);
    node
      .querySelector(ready ? "input" : ".model-link")
      .focus({ preventScroll: true });
    return () => {
      observer.disconnect();
      removeEventListener("resize", place);
    };
  }, [anchor, ready]);
  return createPortal(
    <div
      className="effort-overlay"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) close();
      }}
    >
      <section
        role="dialog"
        aria-label="思考模式"
        className="effort popup"
        data-level={step}
        style={pos}
        ref={panel}
      >
        <header>
          <button
            className="bolt"
            title={
              options.includes("none") ? "切換預設與中等思考" : "重設為模型預設"
            }
            onClick={() =>
              select(
                options.includes("none")
                  ? value === "auto"
                    ? "medium"
                    : "auto"
                  : "auto",
              )
            }
          >
            <Zap key={value} size={18} fill="currentColor" />
          </button>
          <strong key={value} aria-live="polite">
            {ready ? names[value] : "模型預設"}
          </strong>
          <button
            title="重設思考強度"
            aria-label="重設思考強度"
            disabled={!ready}
            onClick={(e) => {
              select("auto");
              if (
                !cfg.reduce &&
                !matchMedia("(prefers-reduced-motion: reduce)").matches
              )
                e.currentTarget
                  .querySelector("svg")
                  .animate(
                    [
                      { transform: "rotate(0)" },
                      { transform: "rotate(-360deg)" },
                    ],
                    { duration: 300, easing: "ease-out" },
                  );
            }}
          >
            <RotateCcw />
          </button>
        </header>
        <button className="model-link" onClick={models} title={model}>
          <span>
            {value === "ultra"
              ? "使用額度消耗更快"
              : model.split("/").pop() || "選擇模型"}
          </span>
          <ChevronRight />
        </button>
        {ready ? (
          <div
            className="track"
            style={{ "--pct": (step / (choices.length - 1)) * 100 + "%" }}
          >
            <i>
              {Array.from({ length: 3 + step * 3 }, (_, n) => (
                <u
                  key={n}
                  style={{
                    left: ((n * 37 + 7) % 97) + "%",
                    top: ((n * 47 + 13) % 84) + 6 + "%",
                    animationDelay: -(n * 0.37) + "s",
                    animationDuration: 1.4 + (n % 4) * 0.34 + "s",
                  }}
                />
              ))}
            </i>
            {choices.map((v, i) => (
              <b
                key={v}
                style={{ left: (i / (choices.length - 1)) * 100 + "%" }}
              />
            ))}
            <em>
              <s key={value} />
            </em>
            <input
              aria-label="思考強度"
              aria-valuetext={names[value]}
              type="range"
              min="0"
              max={choices.length - 1}
              value={step}
              step="1"
              onChange={(e) => select(choices[+e.target.value])}
              onPointerUp={(e) => select(choices[+e.currentTarget.value])}
              onKeyDown={(e) => {
                if (e.key === "Home") select("low");
              }}
            />
          </div>
        ) : (
          <small>
            {provider?.custom
              ? "此自訂 CLI 未設定思考參數範本與允許值，只使用預設。可在設定 → CLI 連接編輯。"
              : provider?.key === "opencode" && provider?.cli
                ? "請先選擇「供應商/模型」才能指定思考等級，點上方名稱換模型。"
                : "此模型沒有已確認的強度選項，點上方名稱換模型。"}
          </small>
        )}
        {ready && provider?.cli && (
          <small className="limit">
            實際送出：{names[native] && !provider.custom ? names[native] + "（" + native + "）" : native}
            {provider.custom && value !== "auto"
              ? " · 依自訂允許值依序對應，超出者用最高值"
              : native !== value && value !== "auto"
                ? " · CLI 不支援「" + names[value] + "」，改用最高可用等級"
                : ""}
            {provider.key === "opencode"
              ? " · 依模型支援，不支援時使用預設"
              : ""}
          </small>
        )}
        {ready && !provider?.cli && (
          <small className="limit">
            模型推理 {names[native]} · 上限 {cap.toLocaleString("en-US")} tokens
          </small>
        )}
      </section>
    </div>,
    document.querySelector(".app"),
  );
}
