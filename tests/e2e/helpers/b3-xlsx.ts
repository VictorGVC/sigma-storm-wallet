import writeXlsxFile, { type Cell } from "write-excel-file/node";

export type B3FixtureSheet = {
  sheet: string;
  rows: Cell[][];
};

export const B3_LISTED_HEADERS = [
  "Produto",
  "Instituição",
  "Conta",
  "Código de Negociação",
  "CNPJ da Empresa",
  "Código ISIN / Distribuição",
  "Tipo",
  "Escriturador",
  "Quantidade",
  "Quantidade Disponível",
  "Quantidade Indisponível",
  "Motivo",
  "Preço de Fechamento",
  "Valor Atualizado",
  "CPF",
];

export interface B3ListedFixtureRow {
  produto?: string | null;
  instituicao?: string | null;
  conta?: string | null;
  ticker: string | null;
  cnpj?: string | null;
  isin?: string | null;
  tipo?: string | null;
  escriturador?: string | null;
  quantidade: number | string | null;
  quantidadeDisponivel?: number | string | null;
  quantidadeIndisponivel?: number | string | null;
  motivo?: string | null;
  precoFechamento?: number | string | null;
  valorAtualizado?: number | string | null;
  cpf?: string | null;
}

export function buildB3ListedRows(
  rows: B3ListedFixtureRow[],
  options?: { includeBlankRow?: boolean; includeTotalRow?: boolean },
): Cell[][] {
  const data: Cell[][] = [B3_LISTED_HEADERS];
  for (const row of rows) {
    data.push([
      row.produto ?? (row.ticker ? `${row.ticker} - ATIVO TESTE` : null),
      row.instituicao ?? "Corretora Exemplo",
      row.conta ?? "00012345",
      row.ticker,
      row.cnpj ?? "00.000.000/0001-00",
      row.isin ?? "BRTESTACNOR0",
      row.tipo ?? "ON",
      row.escriturador ?? "ITAU",
      row.quantidade,
      row.quantidadeDisponivel ?? row.quantidade,
      row.quantidadeIndisponivel ?? 0,
      row.motivo ?? null,
      row.precoFechamento ?? 0,
      row.valorAtualizado ?? 0,
      row.cpf ?? "000.000.000-00",
    ]);
  }
  if (options?.includeBlankRow) {
    data.push(Array(B3_LISTED_HEADERS.length).fill(null));
  }
  if (options?.includeTotalRow) {
    const totalQty = rows.reduce(
      (sum, r) => (typeof r.quantidade === "number" ? sum + r.quantidade : sum),
      0,
    );
    const footer: Cell[] = Array(B3_LISTED_HEADERS.length).fill(null);
    footer[0] = "Total";
    footer[3] = "Total";
    footer[8] = totalQty;
    data.push(footer);
  }
  return data;
}

export async function buildB3XlsxBuffer(sheets: B3FixtureSheet[]): Promise<Buffer> {
  return writeXlsxFile(
    sheets.map((s) => ({
      sheet: s.sheet,
      data: s.rows,
    })),
  ).toBuffer();
}
