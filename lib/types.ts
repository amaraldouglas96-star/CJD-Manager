export type Id = string;

export type DocumentType = 'nota_fiscal' | 'recibo' | 'contrato' | 'outro';

export interface Construction {
  id: Id;
  created_at: string;
  nome: string;
  cliente?: string | null;
  status?: string | null;

  // Contrato
  valor_total_contrato?: number | null;
  saldo_contrato?: number | null;
}

export interface ConstructionMeasurement {
  id: Id;
  created_at: string;
  obra_id: Id;
  data: string;
  valor: number;
  descricao?: string | null;
}

export interface Invoice {
  id: Id;
  created_at: string;
  obra_id?: Id | null;

  numero?: string | null;
  fornecedor?: string | null;
  descricao?: string | null;

  data_emissao?: string | null;
  data_vencimento?: string | null;
  status?: 'Pendente' | 'Pago' | string | null;

  valor?: number | null;
  reembolsavel?: boolean | null;
  valor_reembolso?: number | null;

  documento_id?: Id | null;
}

export interface Payment {
  id: Id;
  created_at: string;
  obra_id?: Id | null;
  data: string;
  valor: number;
  descricao?: string | null;
  reembolsavel?: boolean | null;
  documento_id?: Id | null;
}

export interface Tax {
  id: Id;
  created_at: string;
  obra_id?: Id | null;
  documento_id?: Id | null;

  tipo: string;
  competencia?: string | null;
  data_vencimento?: string | null;
  valor?: number | null;
  status?: string | null;
  data_pagamento?: string | null;
}

export interface Document {
  id: Id;
  created_at: string;
  obra_id?: Id | null;

  tipo: DocumentType;
  nome_arquivo: string;
  mime_type: string;
  tamanho_bytes: number;

  storage_bucket: string;
  storage_path: string;

  data_documento?: string | null;
  fornecedor_cliente?: string | null;
  valor?: number | null;
  descricao?: string | null;

  ocr_status?: 'pendente' | 'processando' | 'concluido' | 'erro' | null;
  ocr_erro?: string | null;
}

export interface OcrResult {
  valor?: number | null;
  data?: string | null;
  fornecedor_cliente?: string | null;
  descricao?: string | null;
  confianca?: number | null;
}
