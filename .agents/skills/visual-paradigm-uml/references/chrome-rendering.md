# Headless Chrome rendering & PowerShell 5.1 guide

Used to export crisp PNGs of custom HTML/SVG architecture diagrams (such as `hinh-1-2-kien-truc-talentpulse.png`) and visual verification previews of Visual Paradigm XML layouts (`class_preview.png`).

## 1. HTML + SVG diagram authoring pattern

For system architecture or custom multi-zone figures not edited in Visual Paradigm:
1. Build a self-contained `.html` file with fixed pixel canvas width matching the CSS layout (for example `width: 1420px; background: #ffffff;`).
2. Lay out zones and service cards with CSS Grid/Flexbox so typography wraps naturally and cards never clip.
3. Run an inline `<script>` after DOM layout that reads `el.getBoundingClientRect()` to draw exact orthogonal `<svg>` arrows, dashed deployment links, junction dots, and centered labels dynamically into a full-canvas `<svg>` overlay.

## 2. Headless Chrome screenshot command (Windows PowerShell)

Use Chrome synchronously with `-Wait` and explicit `--window-size` slightly larger than the SVG/canvas bounds:

```powershell
Start-Process -FilePath "C:\Program Files\Google\Chrome\Application\chrome.exe" `
  -ArgumentList @(
    "--headless=new",
    "--disable-gpu",
    "--user-data-dir=$env:TEMP\chrome-uml-profile",
    "--window-size=1460,920",
    "--hide-scrollbars",
    "--screenshot=d:\Workspace\Fullstack\talentpulse\docs\images\output.png",
    "file:///d:/Workspace/Fullstack/talentpulse/path/to/diagram.html"
  ) -Wait
```

For large Class Diagrams (for example `2725x3875`), pass `$w = canvas_w + 40` and `$h = canvas_h + 40` to `--window-size`. Always inspect the generated PNG with `read_file` to verify zero overlapping arrows, clipped captions, or jammed connector diamonds.

## 3. Windows PowerShell 5.1 pitfalls to avoid

- Do not chain commands with `&&` in Windows PowerShell 5.1; use `;` with `if ($LASTEXITCODE -eq 0) { ... }` or run checks inside Python.
- Do not redirect text output with `> file.txt` in PowerShell 5.1 when reading it back with UTF-8 Python (`>` writes UTF-16LE BOM). Write output files directly from Python via `Path.write_text(..., encoding="utf-8")`.
- Do not pass multi-quote inline `-c '...'` strings to `python.exe`; use `@' ... '@ | python -` or execute a `.py` script file directly.
- Never walk `node_modules`, `.venv`, `.next`, or `dist` with `Path.rglob("*")`; use `os.walk` and prune excluded directory names in-place (`dirs[:] = [d for d in dirs if d not in SKIP_DIRS]`).
