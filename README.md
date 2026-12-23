# PDF++ Reading Notes

An Obsidian plugin that creates and opens a Markdown reading note in a configured folder for the active PDF, designed to work with [PDF++](https://github.com/RyotaUshio/obsidian-pdf-plus)'s Auto-copy / Auto-focus / Auto-paste workflow.

## Why

PDF++'s Auto-paste pastes annotation links into an already-open Markdown file (the last active/open or last pasted note); it does **not** automatically create a new note for each PDF. This plugin fills that gap:

- When you open a PDF and PDF++ Auto-copy/Auto-focus/Auto-paste is enabled, it finds the paired reading note or creates one in your configured folder.
- It opens that note beside the PDF and returns focus to the PDF, so PDF++ auto-paste targets this note.

## Features

- Settings → **阅读笔记文件夹**: where new reading notes are created (default `阅读文件`).
- Settings → **打开 PDF 时自动创建/打开阅读笔记** (default on).
- Settings → **复用同一个阅读笔记分屏** (default on): reuses a single Markdown pane for reading notes so opening multiple PDFs does not keep splitting the workspace.
- Settings → **只保留一个 PDF 分屏** (default on): when a new PDF opens in a different pane, moves it into the canonical PDF pane and closes the extra PDF split, so opening papers never keeps adding panes.
- Settings → **仅在 PDF++ 开启自动复制/粘贴时生效** (default on): detects PDF++'s `autoCopy` / `autoFocus` / `autoPaste` settings. Turn it off if you want opening any PDF to create/open its reading note regardless of PDF++ auto settings.
- Settings → **创建后提示** (default on).
- Command palette: `PDF++ Reading Notes: 为当前 PDF 创建或打开阅读笔记` — manually create/open the paired note for the active PDF even when PDF++ auto mode is off.
- New notes are named from the paper's extracted title (metadata `Title`, skipping journal names, else first-page layout; same extractor as PDF Auto Annotate), with collision suffixes ` (2)`, ...
- New notes store their PDF mapping in frontmatter:

  ```markdown
  ---
  pdf-source: 论文库捏/原件/paper.pdf
  ---
  ```

- Existing notes with `annotation-target` (from the older Annotator workflow) or `pdf-source` in the reading folder are recognized and reused, so no duplicate note is created.
- If a paired note is already open in a tab, the plugin does not open another split; it leaves the workspace alone.
- By default a single dedicated reading-note pane is reused for different PDFs; opening a new paper replaces the note shown in that pane instead of creating a new split. Turn off **复用同一个阅读笔记分屏** to revert to creating a new split each time.
- If you click the reading-note pane and then open a new PDF (so Obsidian replaces the note pane with the PDF), the plugin restores the two-pane layout: the new PDF is moved into the existing PDF pane and the new reading note is opened in the note pane, without creating extra splits.
- If a new PDF is opened in a brand-new main split while a PDF pane and note pane already exist, the plugin moves the new PDF into the canonical PDF pane, closes the extra PDF split, and reuses the note pane.

## Requirements

- Obsidian 1.5.0 or newer.
- [PDF++](https://github.com/RyotaUshio/obsidian-pdf-plus) with Auto-copy / Auto-paste enabled for the automatic mode (the manual command works without it).

## Installation (manual)

1. Clone/download this repository.
2. Copy `main.js`, `manifest.json`, and `versions.json` into:

   ```text
   <vault>/.obsidian/plugins/pdf-plus-reading-notes/
   ```

3. Restart Obsidian or refresh community plugins, then enable **PDF++ Reading Notes**.

## Usage

1. In PDF++ settings, enable **Auto-copy** and **Auto-paste** (or Auto-focus).
2. In this plugin settings, set **阅读笔记文件夹** (e.g. `论文库捏/阅读文件`).
3. Open a PDF. The plugin finds/creates the reading note in that folder and opens it in a split next to the PDF, then returns focus to the PDF.
4. Select text in PDF as usual; PDF++ pastes the annotation link into the paired reading note automatically.
5. For PDFs that already have an Annotator note (`annotation-target`), that note is reused. If Annotator is still enabled, those notes may open in Annotator view; disable Annotator or remove `annotation-target` if you want to edit them as plain Markdown with PDF++.

## Notes / limitations

- The plugin does not intercept PDF++ itself; it prepares the paired Markdown note and workspace so PDF++'s own auto-paste has the note as target.
- If you switch to a different Markdown note after opening a PDF, PDF++ may paste into that other note (its own target behavior). Reopening the PDF or running the manual command focuses/opens the paired note again.
- Title extraction and note naming happen on first creation; renaming the note later is fine (the `pdf-source` mapping is preserved).

## License

MIT — see [LICENSE](LICENSE).
