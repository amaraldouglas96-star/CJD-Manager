'use client';

import React, { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import moment from 'moment';
import { FileUp, FileDown, Plus, ScanText, Loader2 } from 'lucide-react';

import { supabaseClient } from '@/lib/supabaseClient';
import type { Construction, ConstructionMeasurement, Document, Invoice, OcrResult, Payment, Tax } from '@/lib/types';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Checkbox } from '@/components/ui/checkbox';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Progress } from '@/components/ui/progress';

import { DocumentViewer } from '@/components/documents/DocumentViewer';
import { UploadWithOcr } from '@/components/documents/UploadWithOcr';

function formatBRL(v?: number | null) {
  return (v ?? 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

function safeNumber(v: string) {
  const n = Number(String(v).replace(',', '.'));
  return Number.isFinite(n) ? n : 0;
}

export default function HomePage() {
  const qc = useQueryClient();

  type TabKey = 'dashboard' | 'obras' | 'notas' | 'pagamentos' | 'documentos';
  const [activeTab, setActiveTab] = useState<TabKey>('dashboard');
  const [obraSelecionada, setObraSelecionada] = useState<Construction | null>(null);

  const [filtroReembolsavelNotas, setFiltroReembolsavelNotas] = useState(false);
  const [filtroReembolsavelPagamentos, setFiltroReembolsavelPagamentos] = useState(false);

  const obrasQ = useQuery({
    queryKey: ['obras'],
    queryFn: async (): Promise<Construction[]> => {
      const supabase = supabaseClient();
      const { data, error } = await supabase.from('obras').select('*').order('created_at', { ascending: false });
      if (error) throw error;
      return data as unknown as Construction[];
    },
  });

  const notasQ = useQuery({
    queryKey: ['notas'],
    queryFn: async (): Promise<Invoice[]> => {
      const supabase = supabaseClient();
      const { data, error } = await supabase.from('notas_fiscais').select('*').order('created_at', { ascending: false });
      if (error) throw error;
      return data as unknown as Invoice[];
    },
  });

  const pagamentosQ = useQuery({
    queryKey: ['pagamentos'],
    queryFn: async (): Promise<Payment[]> => {
      const supabase = supabaseClient();
      const { data, error } = await supabase.from('pagamentos').select('*').order('created_at', { ascending: false });
      if (error) throw error;
      return data as unknown as Payment[];
    },
  });

  const documentosQ = useQuery({
    queryKey: ['documentos', obraSelecionada?.id ?? 'all'],
    queryFn: async (): Promise<Document[]> => {
      const supabase = supabaseClient();
      const q = supabase.from('documentos').select('*').order('created_at', { ascending: false });
      const { data, error } = obraSelecionada?.id ? await q.eq('obra_id', obraSelecionada.id) : await q;
      if (error) throw error;
      return data as unknown as Document[];
    },
  });

  const medicoesQ = useQuery({
    queryKey: ['medicoes', obraSelecionada?.id ?? 'none'],
    enabled: !!obraSelecionada?.id,
    queryFn: async (): Promise<ConstructionMeasurement[]> => {
      const supabase = supabaseClient();
      const { data, error } = await supabase
        .from('obra_medicoes')
        .select('*')
        .eq('obra_id', obraSelecionada!.id)
        .order('data', { ascending: false });
      if (error) throw error;
      return data as unknown as ConstructionMeasurement[];
    },
  });

  const stats = useMemo(() => {
    const obras = obrasQ.data ?? [];
    const notas = notasQ.data ?? [];
    const pagamentos = pagamentosQ.data ?? [];

    const totalContratos = obras.reduce((s, o) => s + (o.valor_total_contrato ?? 0), 0);
    const totalNotas = notas.reduce((s, n) => s + (n.valor ?? 0), 0);
    const totalPagamentos = pagamentos.reduce((s, p) => s + (p.valor ?? 0), 0);

    const totalReembolsavelNotas = notas.filter(n => n.reembolsavel).reduce((s, n) => s + (n.valor ?? 0), 0);
    const totalReembolsavelPagamentos = pagamentos.filter(p => p.reembolsavel).reduce((s, p) => s + p.valor, 0);

    return {
      totalContratos,
      totalNotas,
      totalPagamentos,
      totalReembolsavel: totalReembolsavelNotas + totalReembolsavelPagamentos,
      reembolsavelCount: notas.filter(n => n.reembolsavel).length + pagamentos.filter(p => p.reembolsavel).length,
    };
  }, [obrasQ.data, notasQ.data, pagamentosQ.data]);

  const createObra = useMutation({
    mutationFn: async (payload: Partial<Construction>) => {
      const supabase = supabaseClient();
      const { data, error } = await supabase.from('obras').insert(payload).select('*').single();
      if (error) throw error;
      return data as unknown as Construction;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['obras'] }),
  });

  const updateObra = useMutation({
    mutationFn: async ({ id, patch }: { id: string; patch: Partial<Construction> }) => {
      const supabase = supabaseClient();
      const { data, error } = await supabase.from('obras').update(patch).eq('id', id).select('*').single();
      if (error) throw error;
      return data as unknown as Construction;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['obras'] });
      qc.invalidateQueries({ queryKey: ['documentos'] });
    },
  });

  const createNota = useMutation({
    mutationFn: async (payload: Partial<Invoice>) => {
      const supabase = supabaseClient();
      const { data, error } = await supabase.from('notas_fiscais').insert(payload).select('*').single();
      if (error) throw error;
      return data as unknown as Invoice;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['notas'] }),
  });

  const createPagamento = useMutation({
    mutationFn: async (payload: Partial<Payment>) => {
      const supabase = supabaseClient();
      const { data, error } = await supabase.from('pagamentos').insert(payload).select('*').single();
      if (error) throw error;
      return data as unknown as Payment;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['pagamentos'] }),
  });

  const createMedicao = useMutation({
    mutationFn: async (payload: Partial<ConstructionMeasurement>) => {
      const supabase = supabaseClient();
      const { data, error } = await supabase.from('obra_medicoes').insert(payload).select('*').single();
      if (error) throw error;
      return data as unknown as ConstructionMeasurement;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['medicoes', obraSelecionada?.id ?? 'none'] }),
  });

  const exportarJson = async () => {
    if (!obraSelecionada) return;
    const supabase = supabaseClient();

    const [notas, pagamentos, docs, medicoes, impostos] = await Promise.all([
      supabase.from('notas_fiscais').select('*').eq('obra_id', obraSelecionada.id),
      supabase.from('pagamentos').select('*').eq('obra_id', obraSelecionada.id),
      supabase.from('documentos').select('*').eq('obra_id', obraSelecionada.id),
      supabase.from('obra_medicoes').select('*').eq('obra_id', obraSelecionada.id),
      supabase.from('impostos').select('*').eq('obra_id', obraSelecionada.id),
    ]);

    const documentos = (docs.data ?? []) as unknown as Document[];
    const documentosComUrl = await Promise.all(
      documentos.map(async (d) => {
        const { data } = await supabase.storage.from(d.storage_bucket).createSignedUrl(d.storage_path, 60 * 60);
        return { ...d, signed_url: data?.signedUrl ?? null };
      }),
    );

    const payload = {
      obra: obraSelecionada,
      notas: (notas.data ?? []) as Invoice[],
      pagamentos: (pagamentos.data ?? []) as Payment[],
      impostos: (impostos.data ?? []) as Tax[],
      documentos: documentosComUrl,
      medicoes: (medicoes.data ?? []) as ConstructionMeasurement[],
      gerado_em: new Date().toISOString(),
    };

    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${obraSelecionada.nome}_${moment().format('YYYY-MM-DD')}.json`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const notasFiltradas = useMemo(() => {
    const notas = notasQ.data ?? [];
    const scoped = obraSelecionada?.id ? notas.filter(n => n.obra_id === obraSelecionada.id) : notas;
    return filtroReembolsavelNotas ? scoped.filter(n => !!n.reembolsavel) : scoped;
  }, [notasQ.data, obraSelecionada?.id, filtroReembolsavelNotas]);

  const pagamentosFiltrados = useMemo(() => {
    const pagamentos = pagamentosQ.data ?? [];
    const scoped = obraSelecionada?.id ? pagamentos.filter(p => p.obra_id === obraSelecionada.id) : pagamentos;
    return filtroReembolsavelPagamentos ? scoped.filter(p => !!p.reembolsavel) : scoped;
  }, [pagamentosQ.data, obraSelecionada?.id, filtroReembolsavelPagamentos]);

  const contratoMetrics = useMemo(() => {
    if (!obraSelecionada) return null;

    const valorContrato = obraSelecionada.valor_total_contrato ?? 0;
    const totalRecebido = (medicoesQ.data ?? []).reduce((s, m) => s + (m.valor ?? 0), 0);
    const saldo = Math.max(0, valorContrato - totalRecebido);
    const pct = valorContrato > 0 ? Math.min(100, Math.round((totalRecebido / valorContrato) * 100)) : 0;

    return { valorContrato, totalRecebido, saldo, pct };
  }, [obraSelecionada, medicoesQ.data]);

  const [novaObra, setNovaObra] = useState({ nome: '', cliente: '', valor_total_contrato: '' });
  const [novaNota, setNovaNota] = useState({
    obra_id: '',
    numero: '',
    fornecedor: '',
    descricao: '',
    data_emissao: '',
    valor: '',
    reembolsavel: false,
    documento_id: '' as string,
  });
  const [novoPagamento, setNovoPagamento] = useState({
    obra_id: '',
    data: moment().format('YYYY-MM-DD'),
    valor: '',
    descricao: '',
    reembolsavel: false,
    documento_id: '' as string,
  });

  const obras = obrasQ.data ?? [];

  const onOcrComplete = (doc: Document, ocr: OcrResult) => {
    // auto-preenche a nota
    setNovaNota(prev => ({
      ...prev,
      obra_id: obraSelecionada?.id ?? prev.obra_id,
      documento_id: doc.id,
      valor: ocr.valor != null ? String(ocr.valor) : prev.valor,
      data_emissao: ocr.data ?? prev.data_emissao,
      fornecedor: ocr.fornecedor_cliente ?? prev.fornecedor,
      descricao: ocr.descricao ?? prev.descricao,
    }));
  };

  return (
    <div className="min-h-screen">
      <div className="border-b border-[#3D3D3D] bg-[#1E1E1E]">
        <div className="mx-auto max-w-6xl px-3 py-3 sm:px-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <div className="text-lg font-semibold">Gestão de Construção</div>
              <div className="text-sm text-gray-400">Obras, contratos, reembolsos e documentos com OCR</div>
            </div>

            <div className="flex flex-col gap-2 sm:flex-row">
              <div className="flex items-center gap-2">
                <Label className="text-xs text-gray-400">Obra:</Label>
                <select
                  value={obraSelecionada?.id ?? ''}
                  onChange={(e) => {
                    const id = e.target.value;
                    setObraSelecionada(id ? obras.find(o => o.id === id) ?? null : null);
                  }}
                  className="h-10 rounded-md border border-[#3D3D3D] bg-[#2D2D2D] px-3 text-sm text-white"
                >
                  <option value="">Todas</option>
                  {obras.map(o => (
                    <option key={o.id} value={o.id}>
                      {o.nome}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </div>

          <div className="mt-3">
            <Tabs value={activeTab} onValueChange={(v) => setActiveTab(v as TabKey)}>
              <TabsList className="w-full sm:w-auto">
                <TabsTrigger value="dashboard">Dashboard</TabsTrigger>
                <TabsTrigger value="obras">Obras</TabsTrigger>
                <TabsTrigger value="notas">Notas</TabsTrigger>
                <TabsTrigger value="pagamentos">Pagamentos</TabsTrigger>
                <TabsTrigger value="documentos">Documentos</TabsTrigger>
              </TabsList>
            </Tabs>
          </div>
        </div>
      </div>

      <div className="mx-auto max-w-6xl px-3 py-4 sm:px-4">
        {activeTab === 'dashboard' && (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-lg border border-[#3D3D3D] bg-[#1E1E1E] p-4">
              <div className="text-sm text-gray-400">Total de contratos</div>
              <div className="mt-2 text-xl font-semibold">{formatBRL(stats.totalContratos)}</div>
            </div>
            <div className="rounded-lg border border-[#3D3D3D] bg-[#1E1E1E] p-4">
              <div className="text-sm text-gray-400">Total em notas</div>
              <div className="mt-2 text-xl font-semibold">{formatBRL(stats.totalNotas)}</div>
            </div>
            <div className="rounded-lg border border-[#3D3D3D] bg-[#1E1E1E] p-4">
              <div className="text-sm text-gray-400">Total em pagamentos</div>
              <div className="mt-2 text-xl font-semibold">{formatBRL(stats.totalPagamentos)}</div>
            </div>
            <div className="rounded-lg border border-[#3D3D3D] bg-[#1E1E1E] p-4">
              <div className="flex items-center justify-between">
                <div className="text-sm text-gray-400">Reembolsáveis</div>
                <Badge variant="info">{stats.reembolsavelCount}</Badge>
              </div>
              <div className="mt-2 text-xl font-semibold">{formatBRL(stats.totalReembolsavel)}</div>
            </div>

            {obraSelecionada && contratoMetrics && (
              <div className="sm:col-span-2 lg:col-span-4 rounded-lg border border-[#3D3D3D] bg-[#1E1E1E] p-4">
                <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <div className="text-sm text-gray-400">Progresso do contrato</div>
                    <div className="text-base font-semibold">{obraSelecionada.nome}</div>
                  </div>
                  <div className="flex gap-3 text-sm">
                    <div>
                      <div className="text-gray-400">Contrato</div>
                      <div className="font-medium">{formatBRL(contratoMetrics.valorContrato)}</div>
                    </div>
                    <div>
                      <div className="text-gray-400">Recebido</div>
                      <div className="font-medium">{formatBRL(contratoMetrics.totalRecebido)}</div>
                    </div>
                    <div>
                      <div className="text-gray-400">Saldo</div>
                      <div className="font-medium">{formatBRL(contratoMetrics.saldo)}</div>
                    </div>
                  </div>
                </div>
                <div className="mt-3">
                  <Progress value={contratoMetrics.pct} />
                  <div className="mt-2 text-xs text-gray-400">{contratoMetrics.pct}% concluído</div>
                </div>
              </div>
            )}
          </div>
        )}

        {activeTab === 'obras' && (
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <div className="rounded-lg border border-[#3D3D3D] bg-[#1E1E1E] p-4">
              <div className="flex items-center justify-between">
                <div className="text-base font-semibold">Obras</div>
                <Dialog>
                  <DialogTrigger asChild>
                    <Button size="sm">
                      <Plus className="h-4 w-4" />
                      Nova obra
                    </Button>
                  </DialogTrigger>
                  <DialogContent>
                    <DialogHeader>
                      <DialogTitle>Nova obra</DialogTitle>
                      <DialogDescription>Cadastre a obra e os dados do contrato.</DialogDescription>
                    </DialogHeader>
                    <div className="grid gap-3">
                      <div className="grid gap-1">
                        <Label>Nome</Label>
                        <Input value={novaObra.nome} onChange={(e) => setNovaObra(p => ({ ...p, nome: e.target.value }))} />
                      </div>
                      <div className="grid gap-1">
                        <Label>Cliente</Label>
                        <Input value={novaObra.cliente} onChange={(e) => setNovaObra(p => ({ ...p, cliente: e.target.value }))} />
                      </div>
                      <div className="grid gap-1">
                        <Label>Valor total do contrato</Label>
                        <Input
                          inputMode="decimal"
                          placeholder="Ex.: 150000"
                          value={novaObra.valor_total_contrato}
                          onChange={(e) => setNovaObra(p => ({ ...p, valor_total_contrato: e.target.value }))}
                        />
                      </div>
                    </div>
                    <DialogFooter>
                      <Button
                        onClick={async () => {
                          await createObra.mutateAsync({
                            nome: novaObra.nome,
                            cliente: novaObra.cliente || null,
                            valor_total_contrato: safeNumber(novaObra.valor_total_contrato),
                          });
                          setNovaObra({ nome: '', cliente: '', valor_total_contrato: '' });
                        }}
                        disabled={!novaObra.nome || createObra.isPending}
                      >
                        {createObra.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                        Salvar
                      </Button>
                    </DialogFooter>
                  </DialogContent>
                </Dialog>
              </div>

              <div className="mt-3 space-y-2">
                {obras.map(o => (
                  <button
                    key={o.id}
                    onClick={() => setObraSelecionada(o)}
                    className={
                      'w-full rounded-md border px-3 py-2 text-left transition-colors ' +
                      (obraSelecionada?.id === o.id
                        ? 'border-[#0078D4] bg-[#2D2D2D]'
                        : 'border-[#3D3D3D] bg-transparent hover:bg-[#2D2D2D]')
                    }
                  >
                    <div className="flex items-center justify-between">
                      <div className="font-medium">{o.nome}</div>
                      {o.valor_total_contrato ? <Badge variant="default">{formatBRL(o.valor_total_contrato)}</Badge> : null}
                    </div>
                    <div className="text-xs text-gray-400">{o.cliente ?? '—'}</div>
                  </button>
                ))}

                {obras.length === 0 && <div className="text-sm text-gray-400">Nenhuma obra cadastrada.</div>}
              </div>
            </div>

            <div className="rounded-lg border border-[#3D3D3D] bg-[#1E1E1E] p-4">
              <div className="flex items-center justify-between">
                <div>
                  <div className="text-base font-semibold">Contrato e medições</div>
                  <div className="text-sm text-gray-400">{obraSelecionada ? obraSelecionada.nome : 'Selecione uma obra'}</div>
                </div>
                {obraSelecionada ? (
                  <Button variant="outline" size="sm" onClick={exportarJson}>
                    <FileDown className="h-4 w-4" />
                    Exportar JSON
                  </Button>
                ) : null}
              </div>

              {!obraSelecionada ? (
                <div className="mt-4 text-sm text-gray-400">Escolha uma obra para editar o contrato e adicionar medições.</div>
              ) : (
                <>
                  <div className="mt-4 grid gap-3">
                    <div className="grid gap-1">
                      <Label>Valor total do contrato</Label>
                      <Input
                        inputMode="decimal"
                        value={String(obraSelecionada.valor_total_contrato ?? '')}
                        onChange={(e) =>
                          setObraSelecionada((prev) => (prev ? { ...prev, valor_total_contrato: safeNumber(e.target.value) } : prev))
                        }
                        onBlur={async () => {
                          await updateObra.mutateAsync({
                            id: obraSelecionada.id,
                            patch: { valor_total_contrato: obraSelecionada.valor_total_contrato ?? 0 },
                          });
                        }}
                      />
                    </div>
                  </div>

                  <div className="mt-4 rounded-md border border-[#3D3D3D] p-3">
                    <div className="flex items-center justify-between">
                      <div className="text-sm font-medium">Resumo</div>
                      {contratoMetrics ? <Badge variant="info">{contratoMetrics.pct}%</Badge> : null}
                    </div>
                    <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-3 text-sm">
                      <div>
                        <div className="text-gray-400">Recebido</div>
                        <div className="font-medium">{formatBRL(contratoMetrics?.totalRecebido ?? 0)}</div>
                      </div>
                      <div>
                        <div className="text-gray-400">Saldo</div>
                        <div className="font-medium">{formatBRL(contratoMetrics?.saldo ?? 0)}</div>
                      </div>
                      <div>
                        <div className="text-gray-400">Contrato</div>
                        <div className="font-medium">{formatBRL(contratoMetrics?.valorContrato ?? 0)}</div>
                      </div>
                    </div>
                    <div className="mt-3">
                      <Progress value={contratoMetrics?.pct ?? 0} />
                    </div>
                  </div>

                  <div className="mt-4">
                    <div className="flex items-center justify-between">
                      <div className="text-sm font-medium">Medições</div>
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={async () => {
                          await createMedicao.mutateAsync({
                            obra_id: obraSelecionada.id,
                            data: moment().format('YYYY-MM-DD'),
                            valor: 0,
                            descricao: 'Medição',
                          });
                        }}
                        disabled={createMedicao.isPending}
                      >
                        <Plus className="h-4 w-4" />
                        Adicionar
                      </Button>
                    </div>

                    <div className="mt-2 space-y-2">
                      {(medicoesQ.data ?? []).map(m => (
                        <div key={m.id} className="rounded-md border border-[#3D3D3D] bg-[#2D2D2D] p-3">
                          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                            <div className="text-sm">
                              <div className="font-medium">{moment(m.data).format('DD/MM/YYYY')}</div>
                              <div className="text-xs text-gray-400">{m.descricao ?? '—'}</div>
                            </div>
                            <div className="text-sm font-medium">{formatBRL(m.valor)}</div>
                          </div>
                        </div>
                      ))}
                      {(medicoesQ.data ?? []).length === 0 && <div className="text-sm text-gray-400">Nenhuma medição registrada.</div>}
                    </div>
                  </div>
                </>
              )}
            </div>
          </div>
        )}

        {activeTab === 'documentos' && (
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <div className="rounded-lg border border-[#3D3D3D] bg-[#1E1E1E] p-4">
              <div className="flex items-center justify-between">
                <div>
                  <div className="text-base font-semibold">Upload com OCR</div>
                  <div className="text-sm text-gray-400">Suporta PDF, JPG e PNG</div>
                </div>
                <ScanText className="h-5 w-5 text-gray-300" />
              </div>
              <div className="mt-3">
                <UploadWithOcr obraId={obraSelecionada?.id ?? null} onOcrComplete={onOcrComplete} />
              </div>
            </div>

            <div className="rounded-lg border border-[#3D3D3D] bg-[#1E1E1E] p-4">
              <div className="flex items-center justify-between">
                <div>
                  <div className="text-base font-semibold">Visualizador de documentos</div>
                  <div className="text-sm text-gray-400">Miniaturas, preview e download por período</div>
                </div>
                <FileUp className="h-5 w-5 text-gray-300" />
              </div>
              <div className="mt-3">
                <DocumentViewer
                  obraId={obraSelecionada?.id ?? null}
                  documents={documentosQ.data ?? []}
                  isLoading={documentosQ.isLoading}
                />
              </div>
            </div>
          </div>
        )}

        {activeTab === 'notas' && (
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <div className="rounded-lg border border-[#3D3D3D] bg-[#1E1E1E] p-4">
              <div className="flex items-center justify-between">
                <div>
                  <div className="text-base font-semibold">Notas fiscais</div>
                  <div className="text-sm text-gray-400">Marque como reembolsável e filtre na lista</div>
                </div>
                <label className="flex items-center gap-2 text-sm text-gray-200">
                  <Checkbox checked={filtroReembolsavelNotas} onCheckedChange={(v) => setFiltroReembolsavelNotas(!!v)} />
                  Reembolsável
                </label>
              </div>

              <div className="mt-3 space-y-2">
                {notasFiltradas.map(n => (
                  <div key={n.id} className="rounded-md border border-[#3D3D3D] bg-[#2D2D2D] p-3">
                    <div className="flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <div className="truncate text-sm font-medium">{n.fornecedor ?? '—'} {n.numero ? `• ${n.numero}` : ''}</div>
                        <div className="text-xs text-gray-400">{n.data_emissao ? moment(n.data_emissao).format('DD/MM/YYYY') : '—'} • {n.descricao ?? '—'}</div>
                      </div>
                      <div className="flex items-center gap-2">
                        {n.reembolsavel ? <Badge variant="warning">Reembolsável</Badge> : null}
                        <div className="text-sm font-semibold">{formatBRL(n.valor)}</div>
                      </div>
                    </div>
                  </div>
                ))}
                {notasFiltradas.length === 0 && <div className="text-sm text-gray-400">Nenhuma nota encontrada.</div>}
              </div>
            </div>

            <div className="rounded-lg border border-[#3D3D3D] bg-[#1E1E1E] p-4">
              <div className="text-base font-semibold">Nova nota</div>
              <div className="mt-3 grid gap-3">
                <div className="grid gap-1">
                  <Label>Obra</Label>
                  <select
                    value={novaNota.obra_id || obraSelecionada?.id || ''}
                    onChange={(e) => setNovaNota(p => ({ ...p, obra_id: e.target.value }))}
                    className="h-10 rounded-md border border-[#3D3D3D] bg-[#2D2D2D] px-3 text-sm text-white"
                  >
                    <option value="">(sem obra)</option>
                    {obras.map(o => (
                      <option key={o.id} value={o.id}>
                        {o.nome}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div className="grid gap-1">
                    <Label>Número</Label>
                    <Input value={novaNota.numero} onChange={(e) => setNovaNota(p => ({ ...p, numero: e.target.value }))} />
                  </div>
                  <div className="grid gap-1">
                    <Label>Data</Label>
                    <Input type="date" value={novaNota.data_emissao} onChange={(e) => setNovaNota(p => ({ ...p, data_emissao: e.target.value }))} />
                  </div>
                </div>
                <div className="grid gap-1">
                  <Label>Fornecedor</Label>
                  <Input value={novaNota.fornecedor} onChange={(e) => setNovaNota(p => ({ ...p, fornecedor: e.target.value }))} />
                </div>
                <div className="grid gap-1">
                  <Label>Descrição</Label>
                  <Textarea value={novaNota.descricao} onChange={(e) => setNovaNota(p => ({ ...p, descricao: e.target.value }))} />
                </div>
                <div className="grid gap-1">
                  <Label>Valor</Label>
                  <Input inputMode="decimal" value={novaNota.valor} onChange={(e) => setNovaNota(p => ({ ...p, valor: e.target.value }))} />
                </div>
                <label className="flex items-center gap-2 text-sm text-gray-200">
                  <Checkbox checked={novaNota.reembolsavel} onCheckedChange={(v) => setNovaNota(p => ({ ...p, reembolsavel: !!v }))} />
                  Reembolsável
                </label>

                <Button
                  onClick={async () => {
                    await createNota.mutateAsync({
                      obra_id: novaNota.obra_id || obraSelecionada?.id || null,
                      numero: novaNota.numero || null,
                      fornecedor: novaNota.fornecedor || null,
                      descricao: novaNota.descricao || null,
                      data_emissao: novaNota.data_emissao || null,
                      valor: safeNumber(novaNota.valor),
                      reembolsavel: novaNota.reembolsavel,
                      documento_id: novaNota.documento_id || null,
                    });
                    setNovaNota({
                      obra_id: '',
                      numero: '',
                      fornecedor: '',
                      descricao: '',
                      data_emissao: '',
                      valor: '',
                      reembolsavel: false,
                      documento_id: '',
                    });
                  }}
                  disabled={createNota.isPending}
                >
                  {createNota.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                  Salvar nota
                </Button>
              </div>
            </div>
          </div>
        )}

        {activeTab === 'pagamentos' && (
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <div className="rounded-lg border border-[#3D3D3D] bg-[#1E1E1E] p-4">
              <div className="flex items-center justify-between">
                <div>
                  <div className="text-base font-semibold">Pagamentos</div>
                  <div className="text-sm text-gray-400">Reembolsável + filtro e badge</div>
                </div>
                <label className="flex items-center gap-2 text-sm text-gray-200">
                  <Checkbox checked={filtroReembolsavelPagamentos} onCheckedChange={(v) => setFiltroReembolsavelPagamentos(!!v)} />
                  Reembolsável
                </label>
              </div>

              <div className="mt-3 space-y-2">
                {pagamentosFiltrados.map(p => (
                  <div key={p.id} className="rounded-md border border-[#3D3D3D] bg-[#2D2D2D] p-3">
                    <div className="flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <div className="truncate text-sm font-medium">{p.descricao ?? 'Pagamento'}</div>
                        <div className="text-xs text-gray-400">{moment(p.data).format('DD/MM/YYYY')}</div>
                      </div>
                      <div className="flex items-center gap-2">
                        {p.reembolsavel ? <Badge variant="warning">Reembolsável</Badge> : null}
                        <div className="text-sm font-semibold">{formatBRL(p.valor)}</div>
                      </div>
                    </div>
                  </div>
                ))}
                {pagamentosFiltrados.length === 0 && <div className="text-sm text-gray-400">Nenhum pagamento encontrado.</div>}
              </div>
            </div>

            <div className="rounded-lg border border-[#3D3D3D] bg-[#1E1E1E] p-4">
              <div className="text-base font-semibold">Novo pagamento</div>
              <div className="mt-3 grid gap-3">
                <div className="grid gap-1">
                  <Label>Obra</Label>
                  <select
                    value={novoPagamento.obra_id || obraSelecionada?.id || ''}
                    onChange={(e) => setNovoPagamento(p => ({ ...p, obra_id: e.target.value }))}
                    className="h-10 rounded-md border border-[#3D3D3D] bg-[#2D2D2D] px-3 text-sm text-white"
                  >
                    <option value="">(sem obra)</option>
                    {obras.map(o => (
                      <option key={o.id} value={o.id}>
                        {o.nome}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div className="grid gap-1">
                    <Label>Data</Label>
                    <Input type="date" value={novoPagamento.data} onChange={(e) => setNovoPagamento(p => ({ ...p, data: e.target.value }))} />
                  </div>
                  <div className="grid gap-1">
                    <Label>Valor</Label>
                    <Input inputMode="decimal" value={novoPagamento.valor} onChange={(e) => setNovoPagamento(p => ({ ...p, valor: e.target.value }))} />
                  </div>
                </div>
                <div className="grid gap-1">
                  <Label>Descrição</Label>
                  <Textarea value={novoPagamento.descricao} onChange={(e) => setNovoPagamento(p => ({ ...p, descricao: e.target.value }))} />
                </div>
                <label className="flex items-center gap-2 text-sm text-gray-200">
                  <Checkbox checked={novoPagamento.reembolsavel} onCheckedChange={(v) => setNovoPagamento(p => ({ ...p, reembolsavel: !!v }))} />
                  Reembolsável
                </label>

                <Button
                  onClick={async () => {
                    await createPagamento.mutateAsync({
                      obra_id: novoPagamento.obra_id || obraSelecionada?.id || null,
                      data: novoPagamento.data,
                      valor: safeNumber(novoPagamento.valor),
                      descricao: novoPagamento.descricao || null,
                      reembolsavel: novoPagamento.reembolsavel,
                      documento_id: novoPagamento.documento_id || null,
                    });
                    setNovoPagamento({
                      obra_id: '',
                      data: moment().format('YYYY-MM-DD'),
                      valor: '',
                      descricao: '',
                      reembolsavel: false,
                      documento_id: '',
                    });
                  }}
                  disabled={createPagamento.isPending}
                >
                  {createPagamento.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                  Salvar pagamento
                </Button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
