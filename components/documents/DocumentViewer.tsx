'use client';

/* eslint-disable @next/next/no-img-element */

import React, { useMemo, useState } from 'react';
import moment from 'moment';
import { Download, ExternalLink, Loader2, Search, ZoomIn, ZoomOut, ChevronLeft, ChevronRight } from 'lucide-react';

import { supabaseClient } from '@/lib/supabaseClient';
import type { Document } from '@/lib/types';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';

type Props = {
  obraId: string | null;
  documents: Document[];
  isLoading: boolean;
};

function isImage(mime: string) {
  return mime.startsWith('image/');
}

function isPdf(mime: string) {
  return mime === 'application/pdf';
}

export function DocumentViewer({ obraId, documents, isLoading }: Props) {
  const [dataInicio, setDataInicio] = useState('');
  const [dataFim, setDataFim] = useState('');
  const [busca, setBusca] = useState('');

  const [previewOpen, setPreviewOpen] = useState(false);
  const [previewIndex, setPreviewIndex] = useState(0);
  const [zoom, setZoom] = useState(1);

  const filtrados = useMemo(() => {
    const lower = busca.trim().toLowerCase();

    return documents.filter((d) => {
      const dt = d.data_documento ?? d.created_at;
      if (dataInicio && moment(dt).isBefore(moment(dataInicio), 'day')) return false;
      if (dataFim && moment(dt).isAfter(moment(dataFim), 'day')) return false;

      if (!lower) return true;
      return (
        d.nome_arquivo.toLowerCase().includes(lower) ||
        (d.descricao ?? '').toLowerCase().includes(lower) ||
        (d.fornecedor_cliente ?? '').toLowerCase().includes(lower)
      );
    });
  }, [documents, busca, dataInicio, dataFim]);

  const openPreview = (idx: number) => {
    setPreviewIndex(idx);
    setZoom(1);
    setPreviewOpen(true);
  };

  const docAtual = filtrados[previewIndex] ?? null;

  const getSignedUrl = async (d: Document) => {
    // Usa signed URLs para evitar bucket público.
    const supabase = supabaseClient();
    const { data, error } = await supabase.storage.from(d.storage_bucket).createSignedUrl(d.storage_path, 60);
    if (error) throw error;
    return data.signedUrl;
  };

  const baixarDocumento = async (d: Document) => {
    const supabase = supabaseClient();
    const { data, error } = await supabase.storage.from(d.storage_bucket).download(d.storage_path);
    if (error) throw error;
    const url = URL.createObjectURL(data);
    const a = document.createElement('a');
    a.href = url;
    a.download = d.nome_arquivo;
    a.click();
    URL.revokeObjectURL(url);
  };

  const baixarLote = async () => {
    // Sem zip: dispara downloads individuais (compatível sem deps extras)
    for (const d of filtrados) {
      await baixarDocumento(d);
      await new Promise((r) => setTimeout(r, 200));
    }
  };

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div className="grid gap-1">
          <Label>Data início</Label>
          <Input type="date" value={dataInicio} onChange={(e) => setDataInicio(e.target.value)} />
        </div>
        <div className="grid gap-1">
          <Label>Data fim</Label>
          <Input type="date" value={dataFim} onChange={(e) => setDataFim(e.target.value)} />
        </div>
        <div className="grid gap-1">
          <Label>Buscar</Label>
          <div className="relative">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
            <Input className="pl-9" placeholder="Arquivo, descrição, fornecedor/cliente" value={busca} onChange={(e) => setBusca(e.target.value)} />
          </div>
        </div>
      </div>

      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div className="text-sm text-gray-400">
          {obraId ? 'Documentos da obra selecionada' : 'Documentos (todas as obras)'} • {filtrados.length} item(ns)
        </div>
        <Button variant="outline" size="sm" onClick={baixarLote} disabled={filtrados.length === 0}>
          <Download className="h-4 w-4" />
          Baixar por período
        </Button>
      </div>

      {isLoading ? (
        <div className="flex items-center gap-2 text-sm text-gray-400">
          <Loader2 className="h-4 w-4 animate-spin" />
          Carregando documentos...
        </div>
      ) : null}

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
        {filtrados.map((d, idx) => (
          <button
            key={d.id}
            onClick={() => openPreview(idx)}
            className="rounded-md border border-[#3D3D3D] bg-[#2D2D2D] p-2 text-left hover:bg-[#333333]"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="truncate text-xs font-medium">{d.nome_arquivo}</div>
              {d.ocr_status === 'concluido' ? <Badge variant="success">OCR</Badge> : d.ocr_status === 'erro' ? <Badge variant="warning">Erro</Badge> : null}
            </div>
            <div className="mt-1 text-[11px] text-gray-400">
              {moment(d.data_documento ?? d.created_at).format('DD/MM/YYYY')} • {d.tipo}
            </div>
            <div className="mt-2 h-16 rounded bg-[#1E1E1E] border border-[#3D3D3D] flex items-center justify-center text-xs text-gray-400">
              {isImage(d.mime_type) ? 'Imagem' : isPdf(d.mime_type) ? 'PDF' : 'Arquivo'}
            </div>
          </button>
        ))}
      </div>

      {filtrados.length === 0 && !isLoading ? <div className="text-sm text-gray-400">Nenhum documento encontrado.</div> : null}

      <Dialog open={previewOpen} onOpenChange={setPreviewOpen}>
        <DialogContent className="max-w-4xl">
          <DialogHeader>
            <DialogTitle>Pré-visualização</DialogTitle>
          </DialogHeader>

          {docAtual ? (
            <div className="space-y-3">
              <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0">
                  <div className="truncate text-sm font-medium">{docAtual.nome_arquivo}</div>
                  <div className="text-xs text-gray-400">
                    {moment(docAtual.data_documento ?? docAtual.created_at).format('DD/MM/YYYY')} • {docAtual.mime_type}
                  </div>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setPreviewIndex((i) => Math.max(0, i - 1))}
                    disabled={previewIndex === 0}
                  >
                    <ChevronLeft className="h-4 w-4" />
                    Anterior
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setPreviewIndex((i) => Math.min(filtrados.length - 1, i + 1))}
                    disabled={previewIndex >= filtrados.length - 1}
                  >
                    Próximo
                    <ChevronRight className="h-4 w-4" />
                  </Button>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <Button variant="outline" size="sm" onClick={() => setZoom((z) => Math.max(0.5, Number((z - 0.1).toFixed(2))))}>
                  <ZoomOut className="h-4 w-4" />
                  Zoom -
                </Button>
                <Button variant="outline" size="sm" onClick={() => setZoom((z) => Math.min(2.5, Number((z + 0.1).toFixed(2))))}>
                  <ZoomIn className="h-4 w-4" />
                  Zoom +
                </Button>
                <div className="text-xs text-gray-400">Zoom: {Math.round(zoom * 100)}%</div>
              </div>

              <div className="rounded-md border border-[#3D3D3D] bg-[#0f0f0f] p-2 overflow-auto max-h-[60vh]">
                <PreviewBody doc={docAtual} zoom={zoom} getSignedUrl={getSignedUrl} />
              </div>
            </div>
          ) : (
            <div className="text-sm text-gray-400">Nenhum documento selecionado.</div>
          )}

          <DialogFooter>
            {docAtual ? (
              <>
                <Button
                  variant="outline"
                  onClick={async () => {
                    await baixarDocumento(docAtual);
                  }}
                >
                  <Download className="h-4 w-4" />
                  Baixar
                </Button>
                <Button
                  onClick={async () => {
                    const url = await getSignedUrl(docAtual);
                    window.open(url, '_blank', 'noopener,noreferrer');
                  }}
                >
                  <ExternalLink className="h-4 w-4" />
                  Abrir em nova aba
                </Button>
              </>
            ) : null}
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function PreviewBody({
  doc,
  zoom,
  getSignedUrl,
}: {
  doc: Document;
  zoom: number;
  getSignedUrl: (d: Document) => Promise<string>;
}) {
  const [url, setUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  React.useEffect(() => {
    let alive = true;
    setLoading(true);
    setError(null);
    setUrl(null);

    (async () => {
      try {
        const signedUrl = await getSignedUrl(doc);
        if (!alive) return;
        setUrl(signedUrl);
      } catch (e: unknown) {
        if (!alive) return;
        const msg = e instanceof Error ? e.message : 'Erro ao gerar link do arquivo.';
        setError(msg);
      } finally {
        if (!alive) return;
        setLoading(false);
      }
    })();

    return () => {
      alive = false;
    };
  }, [doc, getSignedUrl]);

  if (loading) {
    return (
      <div className="flex items-center gap-2 text-sm text-gray-400">
        <Loader2 className="h-4 w-4 animate-spin" />
        Carregando preview...
      </div>
    );
  }

  if (error) return <div className="text-sm text-red-300">{error}</div>;
  if (!url) return <div className="text-sm text-gray-400">Sem URL de preview.</div>;

  if (isPdf(doc.mime_type)) {
    return (
      <div style={{ transform: `scale(${zoom})`, transformOrigin: 'top left' }}>
        <iframe src={url} className="h-[55vh] w-full rounded" />
      </div>
    );
  }

  if (isImage(doc.mime_type)) {
    return (
      <div style={{ transform: `scale(${zoom})`, transformOrigin: 'top left' }}>
        <img src={url} alt={doc.nome_arquivo} className="max-w-none" />
      </div>
    );
  }

  return (
    <div className="text-sm text-gray-400">
      Pré-visualização não disponível para este tipo de arquivo. Use “Abrir em nova aba”.
    </div>
  );
}
