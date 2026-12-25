"""Small helpers to read HTML tables from Wikipedia."""
import re

from bs4 import BeautifulSoup


def cell_text(cell):
    """Visible text of a cell, with footnote markers kept out of the way."""
    for sup in cell.select("sup.reference, style, script"):
        sup.decompose()
    return " ".join(cell.get_text(" ", strip=True).split())


def expand_table(table, with_ids=False):
    """Return the table as a list of rows, applying rowspan and colspan.

    `table` is an HTML string or a BeautifulSoup <table> tag. With `with_ids`,
    each value is a (text, id) pair so that copies of one cell can be told apart.
    """
    if isinstance(table, str):
        table = BeautifulSoup(table, "lxml").find("table")
    grid = []
    pending = {}  # column -> (rows_left, value)
    count = 0
    for tr in table.find_all("tr"):
        if tr.find_parent("table") is not table:
            continue
        row = []
        cells = tr.find_all(["td", "th"], recursive=False)
        i = 0
        col = 0
        while i < len(cells) or col in pending:
            if col in pending:
                left, value = pending[col]
                row.append(value)
                if left > 1:
                    pending[col] = (left - 1, value)
                else:
                    del pending[col]
                col += 1
                continue
            cell = cells[i]
            i += 1
            count += 1
            value = (cell_text(cell), count) if with_ids else cell_text(cell)
            rowspan = _span(cell.get("rowspan"))
            for _ in range(_span(cell.get("colspan"))):
                row.append(value)
                if rowspan > 1:
                    pending[col] = (rowspan - 1, value)
                col += 1
        grid.append(row)
    return grid


def _span(value):
    match = re.match(r"\s*(\d+)", value or "")
    return max(1, int(match.group(1))) if match else 1


def parse_number(text):
    """First quantity written in a cell, or None when there is no quantity."""
    if text is None:
        return None
    cleaned = re.sub(r"\[[^\]]*\]", " ", text)
    cleaned = cleaned.replace("\xa0", " ").strip()
    match = re.match(r"^[~≈>≥+c.\s]*(\d{1,3}(?:,\d{3})+|\d+)", cleaned)
    return int(match.group(1).replace(",", "")) if match else None
