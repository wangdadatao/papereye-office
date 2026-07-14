#!/usr/bin/env python3
"""Apply PaperEye's source-level spreadsheet navigation extension to the packaged web-apps."""

from __future__ import annotations

import os
from pathlib import Path

WEB_APPS_ROOT = Path("/var/www/onlyoffice/documentserver/web-apps")
API_TEMPLATE = WEB_APPS_ROOT / "apps/api/documents/api.js.tpl"
SPREADSHEET_MAIN = WEB_APPS_ROOT / "apps/spreadsheeteditor/main/app/controller/Main.js"


def replace_once(path: Path, old: str, new: str) -> None:
    content = path.read_text(encoding="utf-8")
    count = content.count(old)
    if count != 1:
        raise RuntimeError(f"Expected exactly one patch target in {path}, found {count}")

    original_mode = path.stat().st_mode
    os.chmod(path, original_mode | 0o200)
    try:
        path.write_text(content.replace(old, new, 1), encoding="utf-8")
    finally:
        os.chmod(path, original_mode)


API_SERVICE_COMMAND = """        var _serviceCommand = function(command, data) {
            _sendCommand({
                command: 'internalCommand',
                data: {
                    command: command,
                    data: data
                }
            });
        };
"""

API_NAVIGATION_COMMAND = API_SERVICE_COMMAND + """
        var _navigateToSpreadsheetRange = function(reference) {
            if (_config.documentType !== 'cell' && _config.documentType !== 'spreadsheet') {
                throw new Error('navigateToSpreadsheetRange is available for spreadsheets only');
            }
            if (typeof reference !== 'string') {
                throw new TypeError('Spreadsheet range reference must be a string');
            }

            reference = reference.trim();
            if (!reference || reference.length > 255 || /[\\u0000-\\u001f\\u007f]/.test(reference)) {
                throw new TypeError('Spreadsheet range reference is invalid');
            }

            _serviceCommand('papereye:navigateToRange', reference);
        };
"""

API_EXPORT = """            serviceCommand      : _serviceCommand,
            attachMouseEvents   : _attachMouseEvents,"""

API_NAVIGATION_EXPORT = """            serviceCommand      : _serviceCommand,
            navigateToSpreadsheetRange: _navigateToSpreadsheetRange,
            attachMouseEvents   : _attachMouseEvents,"""

MAIN_COMMANDS = """                    case 'setOleData':      this.setOleData(data.data); break;
                    case 'getOleData':      this.getOleData(); break;
                    case 'setAppDisabled':"""

MAIN_NAVIGATION_COMMAND = """                    case 'setOleData':      this.setOleData(data.data); break;
                    case 'getOleData':      this.getOleData(); break;
                    case 'papereye:navigateToRange':
                        if (typeof data.data === 'string') {
                            var reference = data.data.trim();
                            if (reference && reference.length <= 255 && !/[\\u0000-\\u001f\\u007f]/.test(reference)) {
                                this.api.asc_findCell(reference);
                            }
                        }
                        break;
                    case 'setAppDisabled':"""


def main() -> None:
    replace_once(API_TEMPLATE, API_SERVICE_COMMAND, API_NAVIGATION_COMMAND)
    replace_once(API_TEMPLATE, API_EXPORT, API_NAVIGATION_EXPORT)
    replace_once(SPREADSHEET_MAIN, MAIN_COMMANDS, MAIN_NAVIGATION_COMMAND)
    print("PaperEye spreadsheet navigation patch applied")


if __name__ == "__main__":
    main()
