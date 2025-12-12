'use client';

import React, { useMemo, useState } from 'react';
import { Loader2, UploadCloud } from 'lucide-react';

import { supabaseClient } from '@/lib/supabaseClient';
import type { Document, OcrResult } from '@/lib/types';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Badge } from '@/components/ui/badge';

type Props = {
  obraId: string | null;
  onOcrComplete?: (document: Document, ocr: OcrResult) => void;
};

function getExt(name: string) {
  const i = name.lastIndexOf('.');
  return i >= 0 ? name.slice(i + 1).toLowerCase() : '';
}

function guessMime(file: File) {
  if (file.type) return file.type;
  const ext = getExt(file.name);
  if (ext === 'pdf') return 'application/pdf';
  if (ext === 'png') return 'image/png';
  if (ext === 'jpg' || ext === 'jpeg') return 'image/jpeg';
  return 'application/octet-stream';
}

async function fileToBase64(file: File) {
  const buf = await file.arrayBuffer();
  const bytes = new Uint8Array(buf);
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin);
}

export function UploadWithOcr({ obraId, onOcrComplete }: Props) {
  const [tipo, setTipo] = useState<Document['tipo']>('nota_fiscal');
  const [file, setFile] = useState<File | null>(null);
  const [isUploading, setIsUploading] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [ultimoDoc, setUltimoDoc] = useState<Document | null>(null);
  const [ultimoOcr, setUltimoOcr] = useState<OcrResult | null>(null);

  const supported = useMemo(() => {
    if (!file) return true;
    const mt = guessMime(file);
    return mt === 'application/pdf' || mt === 'image/png' || mt === 'image/jpeg';
  }, [file]);

  const handleUpload = async () => {
    setErro(null);
    setUltimoDoc(null);
    setUltimoOcr(null);

    if (!file) return;
    if (!supported) {
      setErro('Formato não suportado. Envie PDF, JPG ou PNG.');
      return;
    }

    setIsUploading(true);

    try {
      const supabase = supabaseClient();
      // 1) Upload para Storage
      const bucket = 'documents';
      const now = new Date();
      const safeName = file.name.replace(/[^a-zA-Z0-9._-]+/g, '_');
      const path = `${obraId ?? 'geral'}/${now.toISOString().slice(0, 10)}/${crypto.randomUUID()}_${safeName}`;

      const { error: upErr } = await supabase.storage.from(bucket).upload(path, file, {
        upsert: false,
        contentType: guessMime(file),
      });
      if (upErr) throw upErr;

      // 2) Cria registro de documento
      const insertPayload = {
        obra_id: obraId,
        tipo,
        nome_arquivo: file.name,
        mime_type: guessMime(file),
        tamanho_bytes: file.size,
        storage_bucket: bucket,
        storage_path: path,
        ocr_status: 'processando',
      };

      const { data: doc, error: docErr } = await supabase.from('documentos').insert(insertPayload).select('*').single();
      if (docErr) throw docErr;

      setUltimoDoc(doc as unknown as Document);

      // 3) OCR via Edge Function (env: OPENAI_API_KEY)
      // Para reduzir acoplamento com URLs assinadas, envia base64 + mime.
      const b64 = await fileToBase64(file);
      const { data: ocrResp, error: ocrErr } = await supabase.functions.invoke('ocr', {
        body: {
          document_id: doc.id,
          filename: file.name,
          mime_type: guessMime(file),
          base64: b64,
        },
      });

      if (ocrErr) throw ocrErr;

      const ocr: OcrResult = (ocrResp?.result ?? {}) as unknown as OcrResult;
      setUltimoOcr(ocr);

      // 4) Atualiza metadados do documento
      const patch: Partial<Document> = {
        ocr_status: 'concluido',
        data_documento: ocr.data ?? null,
        fornecedor_cliente: ocr.fornecedor_cliente ?? null,
        valor: ocr.valor ?? null,
        descricao: ocr.descricao ?? null,
      };
      const { data: updated, error: updErr } = await supabase.from('documentos').update(patch).eq('id', doc.id).select('*').single();
      if (updErr) throw updErr;

      setUltimoDoc(updated as unknown as Document);
      onOcrComplete?.(updated as unknown as Document, ocr);

      setFile(null);
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : 'Erro ao processar o documento.';
      setErro(msg);

      if (ultimoDoc?.id) {
        const supabase = supabaseClient();
        await supabase
          .from('documentos')
          .update({ ocr_status: 'erro', ocr_erro: msg })
          .eq('id', ultimoDoc.id);
      }
    } finally {
      setIsUploading(false);
    }
  };

  return (
    <div className="space-y-3">
      <div className="grid gap-1">
        <Label>Tipo de documento</Label>
        <Select value={tipo} onValueChange={(v) => setTipo(v as Document['tipo'])}>
          <SelectTrigger>
            <SelectValue placeholder="Selecione" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="nota_fiscal">Nota fiscal</SelectItem>
            <SelectItem value="recibo">Recibo</SelectItem>
            <SelectItem value="contrato">Contrato</SelectItem>
            <SelectItem value="outro">Outro</SelectItem>
          </SelectContent>
        </Select>
      </div>

      <div className="grid gap-1">
        <Label>Arquivo (PDF, JPG, PNG)</Label>
        <Input
          type="file"
          accept="application/pdf,image/png,image/jpeg"
          onChange={(e) => setFile(e.target.files?.[0] ?? null)}
        />
        {!supported && <div className="text-xs text-red-400">Formato não suportado.</div>}
      </div>

      <Button onClick={handleUpload} disabled={!file || isUploading || !supported} className="w-full">
        {isUploading ? <Loader2 className="h-4 w-4 animate-spin" /> : <UploadCloud className="h-4 w-4" />}
        {isUploading ? 'Processando OCR...' : 'Enviar e extrair dados'}
      </Button>

      {erro ? <div className="rounded-md border border-red-700/50 bg-red-700/10 p-3 text-sm text-red-200">{erro}</div> : null}

      {ultimoDoc ? (
        <div className="rounded-md border border-[#3D3D3D] bg-[#2D2D2D] p-3">
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="truncate text-sm font-medium">{ultimoDoc.nome_arquivo}</div>
              <div className="text-xs text-gray-400">OCR: {ultimoDoc.ocr_status ?? '—'}</div>
            </div>
            {ultimoOcr?.confianca != null ? <Badge variant="info">Confiança: {Math.round(ultimoOcr.confianca * 100)}%</Badge> : null}
          </div>
        </div>
      ) : null}
    </div>
  );
}
