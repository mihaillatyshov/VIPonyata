/** TSV uses quoted cells to keep line breaks and tabs inside a single cell. */
export const escapeClipboardCell = (value: string) =>
    /[\t\r\n"]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value;

export const parseClipboardTable = (text: string, preserveEmptyRows = false): string[][] => {
    const rows: string[][] = [];
    let row: string[] = [];
    let cell = "";
    let inQuotes = false;

    for (let index = 0; index < text.length; index += 1) {
        const char = text[index];
        if (char === '"' && (inQuotes || cell === "")) {
            if (inQuotes && text[index + 1] === '"') {
                cell += '"';
                index += 1;
            } else {
                inQuotes = !inQuotes;
            }
        } else if (!inQuotes && char === "\t") {
            row.push(cell);
            cell = "";
        } else if (!inQuotes && (char === "\r" || char === "\n")) {
            if (char === "\r" && text[index + 1] === "\n") index += 1;
            row.push(cell);
            rows.push(row);
            row = [];
            cell = "";
        } else {
            cell += char;
        }
    }
    if (cell !== "" || row.length > 0) rows.push([...row, cell]);
    return preserveEmptyRows ? rows : rows.filter((cells) => cells.some((value) => value.trim() !== ""));
};

/** Overwrite a rectangle from its active cell, keeping row IDs and cells outside the rectangle. */
export const pasteClipboardCells = <TCol extends string, TRow extends Record<TCol, string>>(
    rows: readonly TRow[],
    cols: readonly TCol[],
    cells: readonly string[][],
    start: { rowIndex: number; colIndex: number },
    makeRow: () => TRow,
): TRow[] => {
    const next = [...rows];
    if (start.rowIndex < 0 || start.colIndex < 0 || start.colIndex >= cols.length) return next;
    cells.forEach((values, rowOffset) => {
        const rowIndex = start.rowIndex + rowOffset;
        while (next.length <= rowIndex) next.push(makeRow());
        const row = { ...next[rowIndex] };
        values.slice(0, cols.length - start.colIndex).forEach((value, colOffset) => {
            row[cols[start.colIndex + colOffset]] = value.trim() as TRow[TCol];
        });
        next[rowIndex] = row;
    });
    return next;
};
