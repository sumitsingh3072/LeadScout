"""Excel export of the lead list. Small enough to return in the response itself."""

from __future__ import annotations

from io import BytesIO

from openpyxl import Workbook
from openpyxl.styles import Font

COLUMNS = [
    ("Company", "company", 28), ("Website", "site", 30), ("City", "city", 16), ("Segment", "segment", 16),
    ("Fit", "fit", 6), ("Why", "why", 50), ("Signals", "signals", 60), ("Status", "status", 10),
    ("Email", "email", 28), ("Subject", "subject", 36), ("Draft", "body", 80),
]


def leads_xlsx(rows: list[dict]) -> bytes:
    wb = Workbook()
    ws = wb.active
    ws.title = "Leads"
    ws.append([c[0] for c in COLUMNS])
    for cell in ws[1]:
        cell.font = Font(bold=True)
    for r in rows:
        values = []
        for _, key, _ in COLUMNS:
            v = r.get(key)
            if key == "signals":
                v = "; ".join(f"{s.get('text')} ({s.get('source')})" for s in (v or []))
            values.append(v)
        ws.append(values)
    for i, (_, _, width) in enumerate(COLUMNS, start=1):
        ws.column_dimensions[ws.cell(1, i).column_letter].width = width
    ws.freeze_panes = "A2"
    buf = BytesIO()
    wb.save(buf)
    return buf.getvalue()
