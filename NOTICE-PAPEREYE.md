# PaperEye modification notice

PaperEye Office is based on ONLYOFFICE web-apps and remains licensed under GNU AGPL v3.

Upstream project: https://github.com/ONLYOFFICE/web-apps
Upstream baseline: 9c0ca538c3b211052347df09d2a4d6781f023403
Modified source: https://github.com/wangdadatao/papereye-office
Modification date: 2026-07-14

PaperEye changes:

- Added `DocsAPI.DocEditor.navigateToSpreadsheetRange(reference)`.
- Added the Spreadsheet `papereye:navigateToRange` integration command.
- Reused the existing `Asc.editor.asc_findCell(reference)` behavior to switch sheets,
  scroll and display the native selection without reloading the editor.
- Added a reproducible derivative-image build and end-to-end verification assets.

ONLYOFFICE names, logos and trademarks belong to their respective owner. This fork does not
claim endorsement by or trademark rights from Ascensio System SIA.
