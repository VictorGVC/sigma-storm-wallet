import readXlsxFile from "read-excel-file/node";
import type { B3WorkbookReader } from "@/application/ports";
import type { B3RawSheet } from "@/domain/b3-import";
import type { DomainResult } from "@/domain/portfolio";

export class ReadExcelFileWorkbookReader implements B3WorkbookReader {
  async readWorkbook(buffer: Buffer): Promise<DomainResult<B3RawSheet[]>> {
    if (!buffer || buffer.byteLength === 0) {
      return {
        ok: false,
        error: {
          code: "INVALID_WORKBOOK",
          message: "Uploaded .xlsx file is empty.",
          field: "file",
        },
      };
    }

    try {
      const sheets = await readXlsxFile(buffer);
      if (!Array.isArray(sheets) || sheets.length === 0) {
        return {
          ok: false,
          error: {
            code: "INVALID_WORKBOOK",
            message: "Uploaded .xlsx workbook contains no worksheets.",
            field: "file",
          },
        };
      }
      return {
        ok: true,
        value: sheets.map((s) => ({
          sheetName: s.sheet,
          rows: s.data,
        })),
      };
    } catch {
      return {
        ok: false,
        error: {
          code: "INVALID_WORKBOOK",
          message: "Invalid or corrupted .xlsx workbook.",
          field: "file",
        },
      };
    }
  }
}
