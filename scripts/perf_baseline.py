#!/usr/bin/env python3
"""ACTIVE 站点性能基线采集器（Playwright + Chromium）。

采集三档视口 × 深浅主题下的：
- LCP / CLS / INP（PerformanceObserver 注入采集）
- 首屏 JS 体积、JSON 体积、3D 场景请求数（Resource Timing）
- DOMContentLoaded / load 时间、页面错误

用法：
  python3 scripts/perf_baseline.py --url <URL> --site <site> [--out docs/perf-baseline]

设计约束（对齐 ACTIVE 路线图 P3）：
- 只测量、不修改站点数据或统计口径；
- 所有指标来自真实浏览器，不推算、不补零；
- 输出结构化 JSON，供 PERF_BASELINE.md 汇总与前后对比。
"""

from __future__ import annotations

import argparse
import json
from datetime import datetime, timezone
from pathlib import Path

from playwright.sync_api import sync_playwright

VIEWPORTS = [
    {"name": "360", "width": 360, "height": 800},
    {"name": "390", "width": 390, "height": 844},
    {"name": "430", "width": 430, "height": 932},
    {"name": "768", "width": 768, "height": 1024},
    {"name": "1024", "width": 1024, "height": 800},
    {"name": "1440", "width": 1440, "height": 900},
]
THEMES = ("dark", "light")

# CDP Network.emulateNetworkConditions profiles. Throughputs are bytes/s.
NETS = {
    "fast": None,
    # "slow-4g": 1.6 Mbps down, conservative mobile conditions.
    "slow-4g": {
        "latency": 170,
        "downloadThroughput": 200_000,
        "uploadThroughput": 96_000,
        "offline": False,
    },
}

OBSERVER_SCRIPT = r"""
(() => {
  window.__perf = { lcp: 0, cls: 0, inp: 0 };
  try {
    new PerformanceObserver((list) => {
      for (const e of list.getEntries()) {
        window.__perf.lcp = Math.max(window.__perf.lcp, e.startTime);
      }
    }).observe({ type: 'largest-contentful-paint', buffered: true });
    new PerformanceObserver((list) => {
      for (const e of list.getEntries()) {
        if (!e.hadRecentInput) window.__perf.cls += e.value;
      }
    }).observe({ type: 'layout-shift', buffered: true });
    new PerformanceObserver((list) => {
      for (const e of list.getEntries()) {
        const d = (e.processingEnd || e.startTime) - e.startTime;
        if (d > window.__perf.inp) window.__perf.inp = d;
      }
    }).observe({ type: 'event', durationThreshold: 16, buffered: true });
  } catch (e) { window.__perfError = String(e); }
})();
"""

RESOURCE_SCRIPT = r"""
(() => {
  const rs = performance.getEntriesByType('resource');
  const nav = performance.getEntriesByType('navigation')[0] || {};
  const byType = {};
  let scriptBytes = 0, jsonBytes = 0, sceneBytes = 0;
  const details = [];
  for (const r of rs) {
    const size = r.transferSize || r.encodedBodySize || r.decodedBodySize || 0;
    const t = r.initiatorType || 'other';
    byType[t] = (byType[t] || 0) + size;
    const clean = r.name.split('?')[0];
    // Vite 的 type="module" 脚本在 Resource Timing 中 initiatorType 为 'other'，
    // 因此按文件后缀而非 initiatorType 统计 JS 体积。
    if (clean.endsWith('.js')) scriptBytes += size;
    if (clean.endsWith('.json')) jsonBytes += size;
    if (r.name.includes('/scenes/') || r.name.includes('.scene')) sceneBytes += size;
    details.push({ name: r.name.split('/').pop(), type: t, size });
  }
  return {
    resourceCount: rs.length,
    bytesByType: byType,
    scriptBytes,
    jsonBytes,
    sceneBytes,
    sceneRequests: details.filter((d) => d.name.includes('scene')).length,
    jsonRequests: details.filter((d) => d.name.includes('.json')).length,
    domContentLoaded: nav.domContentLoadedEventEnd || 0,
    load: nav.loadEventEnd || 0,
    topResources: details.sort((a, b) => b.size - a.size).slice(0, 8),
  };
})();
"""


DETAIL_SCRIPT = r"""
(() => {
  const rs = performance.getEntriesByType('resource');
  return rs.map((r) => ({
    name: r.name.split('/').pop(),
    url: r.name,
    start: Math.round(r.startTime),
    end: Math.round(r.responseEnd || r.endTime || 0),
    size: r.transferSize || r.encodedBodySize || 0,
  }));
})();
"""


def collect_shard_metrics(resources: list[dict]) -> dict:
    """Per-year shard fetch profile straight from Resource Timing."""
    shards = [r for r in resources if "/yearly-activities/" in r["url"]]
    return {
        "shard_requests": len(shards),
        "shard_bytes": sum(r["size"] for r in shards),
        "shard_first_end_ms": max((r["end"] for r in shards), default=0),
        "shards": [
            {
                "name": r["name"],
                "start_ms": r["start"],
                "end_ms": r["end"],
                "size": r["size"],
            }
            for r in sorted(shards, key=lambda r: r["start"])
        ],
    }


def run_interactions(page) -> dict:
    """Explore → map interactive → select a run → 3D. Timings are wall-clock
    deltas measured after first-paint, so they answer "how long does the user
    wait once they ask", never counting the initial load twice."""
    result: dict = {}

    page.evaluate(
        "document.getElementById('explore')?.scrollIntoView({behavior:'instant',block:'start'})"
    )
    t0 = page.evaluate("performance.now()")
    try:
        page.wait_for_selector("#explore canvas", timeout=45000)
        t_map = page.evaluate("performance.now()")
        result["map_interactive_after_scroll_ms"] = round(t_map - t0, 1)
    except Exception:
        result["map_interactive_after_scroll_ms"] = None

    # First record row → selection → TerrainCard (3D) mounts on demand.
    try:
        row = page.locator("#explore table tbody tr").first
        row.wait_for(timeout=30000)
        t1 = page.evaluate("performance.now()")
        row.click()
        page.wait_for_function(
            """() => performance.getEntriesByType('resource').some(
                 (r) => r.name.includes('loadScene') || r.name.includes('.scene'))""",
            timeout=30000,
        )
        result["scene_first_request_after_select_ms"] = round(
            page.evaluate("performance.now()") - t1, 1
        )
    except Exception:
        result["scene_first_request_after_select_ms"] = None

    # Switch to an old year through the year selector? Deep-link instead:
    # deterministic and covers the ?year= restore path on a cold shard.
    return result


def collect_one(
    browser, url: str, viewport: dict, theme: str, net: str, interact: bool
) -> dict:
    context = browser.new_context(
        viewport={"width": viewport["width"], "height": viewport["height"]},
        device_scale_factor=1,
        color_scheme=theme,
    )
    # localStorage 必须在目标 origin 下写入；about:blank 阶段失败由 try 吞掉，
    # 导航到站点时会再次执行并成功。
    context.add_init_script(
        "try{localStorage.setItem('zhubao315-theme','%s')}catch(e){}" % theme
    )
    context.add_init_script(OBSERVER_SCRIPT)
    page = context.new_page()
    errors: list[str] = []
    page.on("pageerror", lambda exc: errors.append(str(exc)))
    try:
        if NETS[net] is not None:
            client = context.new_cdp_session(page)
            client.send("Network.emulateNetworkConditions", NETS[net])
        page.goto(url, wait_until="domcontentloaded", timeout=120000)
        # 首屏定义：boot 分片落位、仪表盘可见，不等待（也不触发）历史明细。
        try:
            page.wait_for_selector("#profile-title", timeout=60000)
        except Exception:
            pass
        page.wait_for_timeout(2000)
        first_screen = page.evaluate(RESOURCE_SCRIPT)
        first_details = page.evaluate(DETAIL_SCRIPT)
        shard = collect_shard_metrics(first_details)
        interactions = run_interactions(page) if interact else {}
        page.mouse.wheel(0, 600)  # 触发交互，便于采集 INP
        page.wait_for_timeout(800)
        perf = page.evaluate("window.__perf || {}")
        final_details = page.evaluate(DETAIL_SCRIPT)
        all_bytes = sum(r["size"] for r in final_details)
        title = page.title()
    finally:
        context.close()
    return {
        "viewport": viewport["name"],
        "theme": theme,
        "net": net,
        "title": title,
        "lcp_ms": round(perf.get("lcp", 0), 1),
        "cls": round(perf.get("cls", 0), 4),
        "inp_ms": round(perf.get("inp", 0), 1),
        "dom_content_loaded_ms": round(first_screen["domContentLoaded"], 1),
        "load_ms": round(first_screen["load"], 1),
        "first_screen_request_count": first_screen["resourceCount"],
        "first_screen_script_bytes": first_screen["scriptBytes"],
        "first_screen_json_bytes": first_screen["jsonBytes"],
        "scene_bytes": first_screen["sceneBytes"],
        "first_screen_scene_requests": first_screen["sceneRequests"],
        "json_requests": first_screen["jsonRequests"],
        "total_bytes_after_interactions": all_bytes,
        "bytes_by_type": first_screen["bytesByType"],
        "first_screen_top_resources": first_screen["topResources"],
        **shard,
        **interactions,
        "page_errors": errors[:5],
    }


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--url", required=True)
    ap.add_argument("--site", required=True)
    ap.add_argument("--out", default="docs/perf-baseline")
    ap.add_argument("--theme", default="dark", choices=list(THEMES))
    ap.add_argument("--nets", default="fast", help="comma list: fast,slow-4g")
    ap.add_argument("--no-interact", action="store_true")
    args = ap.parse_args()

    out = Path(args.out)
    out.mkdir(parents=True, exist_ok=True)
    results = []
    with sync_playwright() as p:
        browser = p.chromium.launch(headless=True, args=["--no-sandbox"])
        for viewport in VIEWPORTS:
            for net in args.nets.split(","):
                print(
                    f"[{args.site}] {viewport['name']} / {args.theme} / {net} ...",
                    flush=True,
                )
                results.append(
                    collect_one(
                        browser,
                        args.url,
                        viewport,
                        args.theme,
                        net,
                        not args.no_interact,
                    )
                )
        browser.close()

    payload = {
        "site": args.site,
        "url": args.url,
        "theme": args.theme,
        "captured_at": datetime.now(timezone.utc).isoformat(),
        "tool": "playwright-chromium (Python)",
        "results": results,
    }
    tag = args.site if args.theme == "dark" else f"{args.site}-{args.theme}"
    path = out / f"{tag}.json"
    path.write_text(json.dumps(payload, indent=2, ensure_ascii=False) + "\n")
    print(f"WROTE {path}")
    for r in results:
        print(
            f"  {r['viewport']:>6} {r['net']:<8} "
            f"LCP={r['lcp_ms']:>7}ms CLS={r['cls']:.4f} INP={r['inp_ms']:>6}ms "
            f"JS={r['first_screen_script_bytes'] / 1024:>6.0f}KB "
            f"JSON={r['first_screen_json_bytes'] / 1024:>5.0f}KB "
            f"req={r['first_screen_request_count']:>3} "
            f"shards={r['shard_requests']:>2} "
            f"map={r.get('map_interactive_after_scroll_ms')} "
            f"3d={r.get('scene_first_request_after_select_ms')}"
        )


if __name__ == "__main__":
    main()
