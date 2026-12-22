#!/usr/bin/env python3
"""Fail-closed, read-only proof: 2026-10-25 image fallback is already superseded.

All historical commits remain retained until a separate hygiene gate archives
the original SHA. This script never writes or calls a network endpoint.
"""
from __future__ import annotations
import json
import re
import subprocess
from pathlib import Path

OLD = "6840d8986e44a7860b541e6becb3b5373ef48c09"
HISTORICAL_MAIN = "01ded2c100fbfd8b16897e26113dc5068a83e429"
SRC_PATH = "app/how-it-works/how-it-works.js"
GENERIC_PATH = "app/core/image-fallback.js"
EXPECTED = {
    "app/how-it-works/how-it-works.css",
    "app/how-it-works/how-it-works.js",
    "app/how-it-works/index.html",
    "architecture/generated/primary-pages.manifest.json",
    "architecture/pages/how-it-works.page.html",
}

def git(*args: str) -> str:
    process = subprocess.run(["git", *args], capture_output=True, text=True, encoding="utf-8")
    if process.returncode:
        raise RuntimeError("GIT_FAILED " + " ".join(args) + " " + process.stderr[:250])
    return process.stdout.strip()

def require(ok: bool, message: str) -> None:
    if not ok:
        raise RuntimeError(message)

def verify() -> dict:
    # Historical scope is immutable; live main may advance independently.
    # Pin the observed ref once, then validate the actual relevant consumers.
    live_main = git("rev-parse", "origin/main^{commit}")
    require(git("cat-file", "-t", HISTORICAL_MAIN) == "commit", "HISTORICAL_MAIN_MISSING")
    require(git("merge-base", HISTORICAL_MAIN, live_main) == HISTORICAL_MAIN,
            "HISTORICAL_MAIN_NOT_PRESERVED")
    require(git("cat-file", "-t", OLD) == "commit", "SOURCE_COMMIT_MISSING")
    merge = git("merge-base", HISTORICAL_MAIN, OLD)
    touched = set(git("diff", "--name-only", merge, OLD).splitlines())
    require(touched == EXPECTED, "HISTORIC_SCOPE_CHANGED:" + repr(sorted(touched)))
    old_js = git("show", OLD + ":" + SRC_PATH) + "\n"
    actual = Path(SRC_PATH).read_text(encoding="utf-8")
    require(old_js.startswith("/* Scoped interactive explanation panel. */\n(function(){\n"), "SOURCE_START_CHANGED")
    split = "  const explanations={"
    first, div, trailing = old_js.partition(split)
    current_first, current_div, current_trailing = actual.partition(split)
    main_js = git("show", HISTORICAL_MAIN + ":" + SRC_PATH) + "\n"
    main_first, main_div, _ = main_js.partition(split)
    require(div == split and current_div == split and main_div == split,
            "EXPLANATION_SECTION_MISSING")
    legacy_fullscreen_start = "    const activeFullscreenElement=()=>document.fullscreenElement||document.webkitFullscreenElement||null;\n"
    legacy_fullscreen_end = "    syncFullscreenButton();\n  }\n"
    shared_fullscreen_start = "    window.CasaPublicVideoFullscreen.bind(\n"
    shared_fullscreen_end = "    );\n  }\n"
    require(main_first.count(legacy_fullscreen_start) == 1 and main_first.count(legacy_fullscreen_end) == 1,
            "PINNED_MAIN_FULLSCREEN_SCOPE_DRIFT")
    main_before, main_sep, main_after = main_first.partition(legacy_fullscreen_start)
    _, main_end_sep, main_after = main_after.partition(legacy_fullscreen_end)
    require(bool(main_sep and main_end_sep), "HISTORICAL_FULLSCREEN_SCOPE_BOUNDARY_MISSING")
    normalized_main_first = main_before + "    [shared fullscreen control]\n  }\n" + main_after

    # The public controller may now resolve the same editorial strings from
    # the catalog. Accept only the exact mapping and byte-equivalent values
    # of the pinned historical explanation table.
    catalog = json.loads(subprocess.check_output(
        ["node", "-e", "process.stdout.write(JSON.stringify(require('./app/core/ui-copy.js').publicPages.howItWorks))"],
        text=True, encoding="utf-8"))
    keys = ["escala", "coletivas", "producao", "chapas", "engenharia", "retrabalho"]
    headings = ["h3CompraEmEscala", "h3ComprasColetivas", "h3ProducaoPlanejada",
                "h3AproveitamentoDeMaterial", "h3EngenhariaJaEstudada", "h3MenosRetrabalho"]
    legacy_rows = re.findall(r"    (\w+):\['([^']*)','([^']*)'\]", trailing)
    require([row[0] for row in legacy_rows] == keys, "LEGACY_EDITORIAL_TABLE_CHANGED")
    for (key, title, description), heading in zip(legacy_rows, headings):
        require(catalog["editorial"][heading] == title and catalog["economyDetails"][key] == description,
                "CATALOG_EDITORIAL_VALUE_DRIFT:" + key)
    mapped_table = "\n" + ",\n".join(
        "    " + key + ":[copy.editorial." + heading + ",copy.economyDetails." + key + "]"
        for key, heading in zip(keys, headings)) + "\n  };"
    catalog_binding = "  const copy=window.CASA_UI_COPY.publicPages.howItWorks;\n"

    # Verify the same scoped behavior at both the candidate and live main,
    # not equality of unrelated files or a moving whole-repository SHA.
    def verify_page_handler(page_js: str, label: str) -> None:
        prefix, boundary, explanation = page_js.partition(split)
        require(boundary == split, label + ":EXPLANATION_SECTION_MISSING")
        if catalog_binding in prefix:
            require(prefix.count(catalog_binding) == 1, label + ":CATALOG_BINDING_COUNT")
            prefix = prefix.replace(catalog_binding, "", 1)
            require(explanation.startswith(mapped_table), label + ":CATALOG_MAPPING_DRIFT")
            explanation = trailing.split("\n  };", 1)[0] + "\n  };" + explanation[len(mapped_table):]
        require(prefix.count(shared_fullscreen_start) == 1 and prefix.count(shared_fullscreen_end) == 1,
                label + ":LOC005_SHARED_FULLSCREEN_BINDING_DRIFT")
        before, start_sep, after = prefix.partition(shared_fullscreen_start)
        _, end_sep, after = after.partition(shared_fullscreen_end)
        require(bool(start_sep and end_sep), label + ":FULLSCREEN_SCOPE_BOUNDARY_MISSING")
        normalized = before + "    [shared fullscreen control]\n  }\n" + after
        require(normalized == normalized_main_first, label + ":PAGE_PREFIX_DIFFERS_FROM_HISTORICAL_BASELINE")
        # The editorial panel now releases its listeners and pending frame on
        # page exit. Normalize only this exact, browser-tested lifecycle change.
        if "  function onCardClick(event){" in explanation:
            changes = [
                ("let active=null;\n\n  function place", "let active=null;\n  function place"),
                ("  function onCardClick(event){const card=event.currentTarget,key=card.dataset.economy;",
                 "  cards.forEach(card=>card.addEventListener('click',()=>{const key=card.dataset.economy;"),
                ("panel.hidden=false;place();}\n  cards.forEach(card=>card.addEventListener('click',onCardClick));",
                 "panel.hidden=false;place();}));"),
                ("""  let raf=0;
  function cancelPlacement(){if(raf)cancelAnimationFrame(raf);raf=0;}
  function schedulePlacement(){cancelPlacement();raf=requestAnimationFrame(()=>{raf=0;place();});}
  function onPageShow(event){if(event.persisted)schedulePlacement();}
  function onPageHide(event){
    cancelPlacement();
    if(event.persisted)return;
    cards.forEach(card=>card.removeEventListener('click',onCardClick));
    window.removeEventListener('resize',schedulePlacement);
    window.removeEventListener('pageshow',onPageShow);
    window.removeEventListener('pagehide',onPageHide);
  }
  window.addEventListener('resize',schedulePlacement);
  window.addEventListener('pagehide',onPageHide);
  window.addEventListener('pageshow',onPageShow);""",
                 "  let raf=0;window.addEventListener('resize',()=>{cancelAnimationFrame(raf);raf=requestAnimationFrame(place);});"),
            ]
            for current, historical in changes:
                require(explanation.count(current) == 1, label + ":PANEL_LIFECYCLE_SCOPE_DRIFT")
                explanation = explanation.replace(current, historical, 1)
        require(explanation == trailing, label + ":LEGACY_EXPLANATION_CONTENT_CHANGED")
        require('document.querySelectorAll("[data-image-fallback]")' not in prefix,
                label + ":LEGACY_PAGE_HANDLER_NOT_REMOVED")

    verify_page_handler(actual, "CANDIDATE")
    verify_page_handler(git("show", live_main + ":" + SRC_PATH) + "\n", "LIVE_MAIN")
    for token in ("document.querySelectorAll(\"[data-image-fallback]\")",
                  'figure.querySelector(".study-space-illustration")',
                  'figure.querySelector(".image-fallback")',
                  'image.addEventListener("error",showFallback,{once:true})',
                  "image.complete&&image.naturalWidth===0",
                  'image.hidden=true', 'fallback.hidden=false', 'fallback.setAttribute("aria-label"'):
        require(token in first, "LEGACY_CONTRACT_MISSING:" + token)
    generic = Path(GENERIC_PATH).read_text(encoding="utf-8")
    main_generic = git("show", live_main + ":" + GENERIC_PATH)
    for token in ('document.querySelectorAll("[data-image-fallback]")',
                  'frame.querySelectorAll("img[alt]")', 'ensureFallback(frame)',
                  'image.addEventListener("error", showFallback)',
                  'image.addEventListener("load", restoreImage)',
                  'image.complete && image.naturalWidth === 0',
                  'image.hidden = true', 'fallback.hidden = false',
                  'fallback.setAttribute("role", "img")',
                  'fallback.setAttribute("aria-label", label + ": " + alt)',
                  'description.textContent = alt',
                  'if (frame.dataset.imageFallbackBound === "true") return'):
        require(token in generic, "CANDIDATE_GENERIC_CONTRACT_MISSING:" + token)
        require(token in main_generic, "LIVE_MAIN_GENERIC_CONTRACT_MISSING:" + token)
    old_page = git("show", OLD + ":architecture/pages/how-it-works.page.html")
    current_page = Path("architecture/pages/how-it-works.page.html").read_text(encoding="utf-8")
    current_generated = Path("app/how-it-works/index.html").read_text(encoding="utf-8")
    # Legacy attached the fallback to <figure>; current shared handler attaches
    # it to the inner media frame so failure does not obscure figcaption.
    require('class="study-art" data-image-fallback' in old_page, "LEGACY_STUDY_SCOPE_CHANGED")
    main_page = git("show", live_main + ":architecture/pages/how-it-works.page.html")
    main_generated = git("show", live_main + ":app/how-it-works/index.html")
    for page in (current_page, current_generated, main_page, main_generated):
        require('class="study-art"><div class="study-art-media image-fallback-frame" data-image-fallback>' in page,
                "CURRENT_MEDIA_FRAME_SCOPE_CHANGED")
    for page in (old_page, current_page, current_generated, main_page, main_generated):
        require('class="study-space-illustration"' in page, "STUDY_IMG_NOT_PRESENT")
    for label, page in (("CANDIDATE_SOURCE", current_page), ("CANDIDATE_OUTPUT", current_generated),
                        ("MAIN_SOURCE", main_page), ("MAIN_OUTPUT", main_generated)):
        require(page.count("data-image-fallback") == 18, label + ":FRAME_COUNT_NOT_18")
    scripts = tuple('<script src="/core/image-fallback.js?v=public-image-fallback-v' + version + '"></script>'
                    for version in ("1", "2"))
    page_script = '<script src="how-it-works.js'
    for label, source, generated in (("CANDIDATE", current_page, current_generated),
                                     ("LIVE_MAIN", main_page, main_generated)):
        matched = [script for script in scripts if script in source and script in generated]
        require(len(matched) == 1, label + ":GENERIC_SCRIPT_NOT_LOADED_ON_PUBLISHED_PAGE")
        script = matched[0]
        require(page_script in generated and generated.index(script) > generated.index(page_script),
                label + ":GENERIC_SCRIPT_ORDER_CHANGED")
    for p in ["tests/public-image-fallback.test.mjs", "tests/public-image-fallback-browser.mjs"]:
        require(Path(p).is_file(), "GENERIC_COVERAGE_MISSING:" + p)
    return {"schemaVersion":"M2DA11yImageFallbackSemanticReconciliation/0.1",
      "historicalBranch":"a11y/image-failure-scalable-placeholder-20261025",
      "historicalSha":OLD,"historicalMainSha":HISTORICAL_MAIN,"mainSha":live_main,
      "candidateSha":git("rev-parse", "HEAD"),
      "historicalChangedPaths":sorted(touched),
      "legacyHandlerRemovedFromPage":True,
      "currentGenericRuntime":GENERIC_PATH,
      "currentPageFrames":18,"landingPageFrames":1,
      "coveredContract":["error", "cached-404", "aria-label-alt", "hidden-img",
                         "restore-on-load", "idempotent-scan", "decorative-skip"],
      "status":"SEMANTIC_SUPERSET_STATIC_CONTRACT_PASS",
      "qualification":"Browser gate separately validates 152 render/error/recovery cases. No changes to runtime and no claim of real-device manual review."}

if __name__ == "__main__":
    result=verify()
    print(json.dumps(result, ensure_ascii=False, indent=2))
