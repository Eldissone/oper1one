// backend/services/oper1one/media.js
// Entrada por voz e documentos: transforma áudio, fotos (ex.: cadernos de registo), PDF e folhas
// de cálculo em texto que o cliente pode rever e que os agentes usam como contexto.
const { ai, MODEL } = require('./agents');

const MAX_FILE_BYTES = 8 * 1024 * 1024;

const TYPES = {
  'application/pdf': 'documento',
  'image/jpeg': 'imagem',
  'image/png': 'imagem',
  'image/webp': 'imagem',
  'image/heic': 'imagem',
  'audio/webm': 'voz',
  'audio/ogg': 'voz',
  'audio/mpeg': 'voz',
  'audio/mp3': 'voz',
  'audio/wav': 'voz',
  'audio/x-wav': 'voz',
  'audio/mp4': 'voz',
  'audio/aac': 'voz',
  'text/plain': 'texto',
  'text/csv': 'texto',
  'application/vnd.ms-excel': 'texto' // CSV enviado por alguns browsers no Windows
};

// O MediaRecorder envia por vezes "audio/webm;codecs=opus".
const baseMime = (mime) => String(mime || '').split(';')[0].trim().toLowerCase();
const kindOf = (mime) => TYPES[baseMime(mime)] || null;

const EXTRACT_PROMPT = `
És o assistente de recolha de informação da FINEV Oper1one. Recebes um ficheiro enviado por um
empreendedor ou empresa (ex.: foto de um caderno de registos, factura, relatório, gravação de voz).
Extrai TODA a informação útil para diagnosticar o negócio, em português, como texto simples:
- Transcreve números, datas, quantidades, preços e nomes tal como aparecem (tabelas como linhas "coluna: valor").
- Em áudio, transcreve fielmente o que é dito, sem resumir.
- Não inventes nada; se uma parte for ilegível ou inaudível, escreve [ilegível] ou [inaudível].
- Não acrescentes comentários nem análises.
`.trim();

const TRANSCRIBE_PROMPT = `
Transcreve fielmente este áudio em português (pode ter sotaque angolano e termos locais).
Devolve apenas o texto falado, com pontuação, sem comentários. Se não houver fala, devolve uma string vazia.
`.trim();

async function callModel(prompt, buffer, mime) {
  if (!ai) throw new Error('IA não configurada: defina GEMINI_API_KEY no servidor.');
  const response = await ai.models.generateContent({
    model: MODEL,
    contents: [{
      role: 'user',
      parts: [
        { inlineData: { mimeType: baseMime(mime), data: buffer.toString('base64') } },
        { text: prompt }
      ]
    }],
    config: { temperature: 0.1 }
  });
  return String(response.text || '').trim();
}

// Devolve { kind, text, usedAi }.
async function extractText(buffer, mime) {
  const kind = kindOf(mime);
  if (!kind) throw new Error('Tipo de ficheiro não suportado.');
  if (kind === 'texto') {
    return { kind, text: buffer.toString('utf8').slice(0, 50000), usedAi: false };
  }
  const textOut = await callModel(EXTRACT_PROMPT, buffer, mime);
  if (!textOut) throw new Error('Não foi possível extrair conteúdo deste ficheiro.');
  return { kind, text: textOut.slice(0, 50000), usedAi: true };
}

async function transcribe(buffer, mime) {
  if (kindOf(mime) !== 'voz') throw new Error('Envie um ficheiro de áudio.');
  return callModel(TRANSCRIBE_PROMPT, buffer, mime);
}

module.exports = { MAX_FILE_BYTES, kindOf, extractText, transcribe };
