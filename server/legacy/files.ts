// files.ts - open the legacy files safely, read only (PR-9, PR-10). Nothing here writes to the legacy folders.
import { readFileSync, statSync } from 'node:fs'
import { basename, extname } from 'node:path'
import ExcelJS from 'exceljs'

export const MAX_BYTES = 25 * 1024 * 1024
const ALLOWED = new Set(['.csv', '.txt', '.xlsx', '.xlsm'])

export class FileProblem extends Error {}

export function check(path: string) {
  if (!ALLOWED.has(extname(path).toLowerCase())) throw new FileProblem(`${basename(path)}: not a CSV, TXT or Excel file.`)
  const size = statSync(path).size
  if (size === 0) throw new FileProblem(`${basename(path)}: the file is empty.`)
  if (size > MAX_BYTES) throw new FileProblem(`${basename(path)}: larger than 25 MB.`)
}

/** UTF-8 (with or without BOM), else Windows-1252 - the two encodings SAP GUI downloads use. */
export function readText(path: string): string {
  check(path)
  const raw = readFileSync(path)
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(raw) // TextDecoder drops a leading BOM itself
  }
  catch {
    return new TextDecoder('windows-1252').decode(raw)
  }
}

export interface Row { file: string, sheet: string, row: number, cells: unknown[], fills: string[] }

export const source = (r: { file: string, sheet: string, row: number }) =>
  r.sheet ? `${r.file} > ${r.sheet} > row ${r.row}` : `${r.file} > row ${r.row}`

/** SAP report lists: ';' between fields, no quoting (checked in the real files). */
export function csvRows(path: string): Row[] {
  return readText(path).split(/\r?\n/).map((line, i) => ({
    file: basename(path), sheet: '', row: i + 1, cells: line.split(';').map(c => c.trim()), fills: [],
  }))
}

/** A cell as Python's openpyxl (data_only) gives it: the cached result of a formula, plain text of rich text. */
function plain(value: ExcelJS.CellValue): unknown {
  if (value === null || value === undefined) return null
  if (value instanceof Date || typeof value !== 'object') return value
  if ('result' in value) return plain(value.result as ExcelJS.CellValue) // formula
  if ('richText' in value) return value.richText.map(t => t.text).join('')
  if ('text' in value) return value.text // hyperlink
  if ('error' in value) return null
  return null
}

/** Every sheet of a workbook -> rows with their cells and solid fill colours (yellow = no reply yet). */
export async function excelRows(path: string): Promise<Map<string, Row[]>> {
  check(path)
  const book = new ExcelJS.Workbook()
  try {
    await book.xlsx.load(readFileSync(path) as unknown as ArrayBuffer)
  }
  catch {
    throw new FileProblem(`${basename(path)}: not a readable Excel file.`)
  }
  const sheets = new Map<string, Row[]>()
  for (const ws of book.worksheets) {
    const rows: Row[] = []
    const width = ws.columnCount
    for (let r = 1; r <= ws.rowCount; r++) {
      const row = ws.getRow(r)
      const cells: unknown[] = []
      const fills: string[] = []
      for (let c = 1; c <= width; c++) {
        const cell = row.getCell(c)
        cells.push(plain(cell.value))
        const fill = cell.fill as ExcelJS.FillPattern | undefined
        if (fill?.type === 'pattern' && fill.pattern === 'solid' && fill.fgColor?.argb) fills.push(fill.fgColor.argb)
      }
      while (cells.length && (cells.at(-1) === null || cells.at(-1) === undefined)) cells.pop()
      rows.push({ file: basename(path), sheet: ws.name, row: r, cells, fills })
    }
    sheets.set(ws.name, rows)
  }
  return sheets
}
