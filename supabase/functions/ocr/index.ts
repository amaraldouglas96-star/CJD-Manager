// Supabase Edge Function: ocr
// Extrai dados estruturados de documentos (PDF/JPG/PNG) usando IA.

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1';

type OcrResult = {
  valor?: number | null;
  data?: string | null; // YYYY-MM-DD
  fornecedor_cliente?: string | null;
  descricao?: string | null;
  confianca?: number | null; // 0..1
};

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8' },
  });
}

function pickJson(text: string): any {
  // Tenta extrair o primeiro objeto JSON válido.
  const first = text.indexOf('{');
  const last = text.lastIndexOf('}');
  if (first >= 0 && last > first) {
    const slice = text.slice(first, last + 1);
    return JSON.parse(slice);
  }
  return JSON.parse(text);
}

Deno.serve(async (req) => {
  if (req.method !== 'POST') return jsonResponse({ error: 'Use POST' }, 405);

  const supabaseUrl = Deno.env.get('SUPABASE_URL');
  const supabaseServiceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  const openaiKey = Deno.env.get('OPENAI_API_KEY');
  const model = Deno.env.get('OPENAI_MODEL') ?? 'gpt-4.1-mini';

  if (!openaiKey) return jsonResponse({ error: 'OPENAI_API_KEY não configurada' }, 500);
  if (!supabaseUrl || !supabaseServiceRoleKey) {
    return jsonResponse({ error: 'SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY não configurados' }, 500);
  }

  const supabase = createClient(supabaseUrl, supabaseServiceRoleKey);

  let payload: any;
  try {
    payload = await req.json();
  } catch {
    return jsonResponse({ error: 'JSON inválido' }, 400);
  }

  const documentId = payload?.document_id as string | undefined;
  const filename = payload?.filename as string | undefined;
  const mimeType = payload?.mime_type as string | undefined;
  const base64 = payload?.base64 as string | undefined;

  if (!documentId || !filename || !mimeType || !base64) {
    return jsonResponse({ error: 'Campos obrigatórios: document_id, filename, mime_type, base64' }, 400);
  }

  // Marca como processando
  await supabase.from('documentos').update({ ocr_status: 'processando', ocr_erro: null }).eq('id', documentId);

  const prompt =
    'Você é um sistema de OCR para documentos financeiros e contratos.\n' +
    'Extraia e devolva APENAS um JSON válido com as chaves: valor, data, fornecedor_cliente, descricao, confianca.\n' +
    '- valor: número (sem moeda), use ponto decimal.\n' +
    '- data: no formato YYYY-MM-DD (use a data de emissão/competência principal).\n' +
    '- fornecedor_cliente: nome do fornecedor/cliente principal.\n' +
    '- descricao: resumo curto do documento (máx 120 caracteres).\n' +
    '- confianca: número de 0 a 1.\n' +
    'Se não encontrar algum campo, use null.\n' +
    'Não inclua texto fora do JSON.';

  const inputContent: any[] = [{ type: 'input_text', text: prompt }];

  const dataUrl = `data:${mimeType};base64,${base64}`;

  // Para imagens, usa input_image; para PDF, tenta input_file.
  if (mimeType.startsWith('image/')) {
    inputContent.push({ type: 'input_image', image_url: dataUrl });
  } else if (mimeType === 'application/pdf') {
    inputContent.push({
      type: 'input_file',
      filename,
      file_data: base64,
      mime_type: mimeType,
    });
  } else {
    return jsonResponse({ error: 'Formato não suportado. Use PDF, JPG ou PNG.' }, 400);
  }

  try {
    const resp = await fetch('https://api.openai.com/v1/responses', {
      method: 'POST',
      headers: {
        authorization: `Bearer ${openaiKey}`,
        'content-type': 'application/json',
      },
      body: JSON.stringify({
        model,
        temperature: 0,
        input: [
          {
            role: 'user',
            content: inputContent,
          },
        ],
      }),
    });

    if (!resp.ok) {
      const t = await resp.text();
      await supabase.from('documentos').update({ ocr_status: 'erro', ocr_erro: t.slice(0, 2000) }).eq('id', documentId);
      return jsonResponse({ error: 'Falha ao chamar o serviço de OCR', details: t }, 502);
    }

    const data = await resp.json();
    const outputText: string = data?.output_text ?? '';

    let parsed: OcrResult;
    try {
      parsed = pickJson(outputText) as OcrResult;
    } catch {
      parsed = { valor: null, data: null, fornecedor_cliente: null, descricao: null, confianca: null };
    }

    // Normalização leve
    if (typeof parsed.valor === 'string') {
      const n = Number(parsed.valor.replace(',', '.').replace(/[^0-9.]+/g, ''));
      parsed.valor = Number.isFinite(n) ? n : null;
    }

    if (parsed.data && typeof parsed.data === 'string') {
      const m = parsed.data.match(/\d{4}-\d{2}-\d{2}/);
      parsed.data = m ? m[0] : null;
    }

    if (parsed.confianca != null) {
      const c = Number(parsed.confianca);
      parsed.confianca = Number.isFinite(c) ? Math.max(0, Math.min(1, c)) : null;
    }

    await supabase
      .from('documentos')
      .update({
        ocr_status: 'concluido',
        data_documento: parsed.data ?? null,
        fornecedor_cliente: parsed.fornecedor_cliente ?? null,
        valor: parsed.valor ?? null,
        descricao: parsed.descricao ?? null,
        ocr_erro: null,
      })
      .eq('id', documentId);

    return jsonResponse({ result: parsed });
  } catch (e: any) {
    const msg = e?.message ?? 'Erro inesperado no OCR.';
    await supabase.from('documentos').update({ ocr_status: 'erro', ocr_erro: msg }).eq('id', documentId);
    return jsonResponse({ error: msg }, 500);
  }
});
