import type { Bloco, Contexto, Projeto } from './tipos';

export function novoId(): string {
  return Math.random().toString(36).slice(2, 10);
}

export function novoBloco(titulo: string, duracao: number, campos: Partial<Bloco> = {}): Bloco {
  return { id: novoId(), titulo, duracao, narracao: '', planoCenas: '', textoTela: '', posicao: 'baixo', cenas: [], ...campos };
}

export const contextoVazio = (): Contexto => ({ objetivo: '', publico: '', tom: '' });

/** Completa projetos salvos por versões anteriores do app. */
export function normalizarProjeto(dados: Projeto): Projeto {
  return {
    nome: dados.nome ?? 'Novo vídeo',
    contexto: { ...contextoVazio(), ...(dados.contexto ?? {}) },
    blocos: (dados.blocos ?? []).map((b) => ({ ...novoBloco(b.titulo, b.duracao), ...b, planoCenas: b.planoCenas ?? '' })),
  };
}

export function projetoVazio(): Projeto {
  return { nome: 'Novo vídeo', contexto: contextoVazio(), blocos: [novoBloco('Bloco 1', 8)] };
}

// ---------- Leitura de roteiro colado ----------

export interface RoteiroLido {
  nome: string | null;
  tom: string | null;
  blocos: Bloco[];
}

const CABECALHO = /^\s*\[?\s*(\d{1,2}):(\d{2})\s*[-–—]\s*(\d{1,2}):(\d{2})\s*\]?\s*(.*)$/;
const MARCADOR = /^\s*(?:[*•-]\s*)*(cenas?|visual|narra[çc][ãa]o|[áa]udio|texto na tela)(?:\s*\([^)]*\))?\s*:\s*(.*)$/i;
const FIM = /^\s*(dicas? de legenda|legenda\s*:|o que achou)/i;

function limpar(texto: string): string {
  return texto
    .replace(/^\s*(?:[*•-]\s*)+/gm, '')
    .replace(/^\s*>\s*/gm, '')
    .replace(/\s*\n\s*/g, ' ')
    .replace(/\s+\*\s+/g, ' · ')
    .trim();
}

function semAspas(texto: string): string {
  return texto.replace(/^["“”']+|["“”']+$/g, '').trim();
}

/**
 * Lê um roteiro em texto livre com blocos marcados por tempo, como
 * "[00:00 - 00:08] A Pausa", seguidos de "Cenas: ..." e "Narração: ...".
 */
export function lerRoteiro(texto: string): RoteiroLido {
  const linhas = texto.replace(/\r/g, '').split('\n');
  const lido: RoteiroLido = { nome: null, tom: null, blocos: [] };
  let atual: { bloco: Bloco; campo: 'planoCenas' | 'narracao' | 'textoTela' | null; partes: Record<string, string[]> } | null = null;

  const fechar = () => {
    if (!atual) return;
    const { bloco, partes } = atual;
    bloco.planoCenas = limpar((partes.planoCenas ?? []).join('\n'));
    bloco.narracao = semAspas(limpar((partes.narracao ?? []).join('\n')));
    const naTela = (partes.textoTela ?? []).join('\n') || bloco.planoCenas.match(/texto na tela:\s*([^.]+(?:\([^)]*\))?)/i)?.[1] || '';
    bloco.textoTela = semAspas(limpar(naTela));
    lido.blocos.push(bloco);
    atual = null;
  };

  for (const linha of linhas) {
    if (FIM.test(linha)) { fechar(); break; }
    const cab = linha.match(CABECALHO);
    if (cab) {
      fechar();
      const inicio = Number(cab[1]) * 60 + Number(cab[2]);
      const fim = Number(cab[3]) * 60 + Number(cab[4]);
      atual = { bloco: novoBloco(cab[5].trim() || `Bloco ${lido.blocos.length + 1}`, Math.max(1, fim - inicio)), campo: null, partes: {} };
      continue;
    }
    if (!atual) {
      const nome = linha.match(/roteiro(?: de v[íi]deo)?\s*:\s*["“]?([^"”(]+)/i);
      if (nome && !lido.nome) lido.nome = nome[1].trim();
      const tom = linha.match(/^\s*estilo\s*:\s*(.+)$/i);
      if (tom && !lido.tom) lido.tom = tom[1].trim();
      continue;
    }
    const marca = linha.match(MARCADOR);
    if (marca) {
      const tipo = marca[1].toLowerCase();
      atual.campo = tipo.startsWith('narr') || tipo.startsWith('áu') || tipo.startsWith('au') ? 'narracao'
        : tipo.startsWith('texto') ? 'textoTela' : 'planoCenas';
      (atual.partes[atual.campo] ??= []).push(marca[2]);
    } else if (atual.campo && linha.trim()) {
      (atual.partes[atual.campo] ??= []).push(linha);
    }
  }
  fechar();
  return lido;
}

export const ROTEIRO_EXEMPLO = `Roteiro de Vídeo: "O Recomeço" (Duração: ~45 a 60 segundos)
Estilo: Cinematográfico, dinâmico, narração forte e inspiradora (Voiceover).

[00:00 - 00:08] A Pausa e a Reflexão
 * Cenas: Takes do seu momento parado/bastidores recentes. Você caminhando, pensativo, olhando uma paisagem ou na sua rotina diária fora do trabalho.
 * Narração: > "A vida não é uma linha reta. Às vezes, o algoritmo tenta desligar o que a gente levou tempo pra construir... Mas conta uma coisa: você já viu uma história boa sem um momento de pausa?"
[00:08 - 00:20] A Trajetória e Conquistas (Resgate de Autoridade)
 * Cenas (Vídeos Antigos): * Você recebendo as premiações na barbearia antiga.
   * Cortes rápidos das suas viagens (lifestyle/com sua namorada).
   * Momentos de bastidores e comemorações.
 * Narração: > "Nesse tempo parado, eu olhei pra tudo o que foi feito até aqui. As conquistas, os prêmios, as viagens, as pessoas que caminham do meu lado... E percebi uma coisa fundamental."
[00:20 - 00:35] O Próprio Visagismo e Propósito
 * Cenas: * Transição rápida para você Hoje, na barbearia atual.
   * Cenas de atendimento em movimento: você analisando o formato do rosto de um cliente, usando o espelho, aplicando o visagismo de forma precisa e apaixonada.
 * Narração: > "O digital é só uma vitrine. O que é de verdade fica no conhecimento, na técnica e na transformação que o Visagismo entrega na vida de cada cliente. A minha identidade ninguém apaga."
[00:35 - 00:50] A Filosofia e a Promessa
 * Cenas: * Cenas marcantes da marca VICTOR ELIAS (detalhes de ferramentas, logo ou assinatura).
   * Olhar focado para a câmera ou finalizando uma grande transformação no corte.
 * Narração: > "Recomeçar não é voltar ao zero. É continuar de onde parou, mas com muito mais força e clareza. Eu não vou parar."
[00:50 - 01:00] Chamada para Ação (CTA)
 * Cenas: Você sorrindo/focado, convidando para o novo momento. Texto na tela: @victorelias (Novo Perfil).
 * Narração: > "Bem-vindo à nova era da marca Victor Elias. Segue o perfil, compartilha e faz parte desse recomeço comigo."`;

/** Roteiro de exemplo: "O Recomeço" (Reels manifesto, ~60 s). */
export function roteiroExemplo(): Projeto {
  const lido = lerRoteiro(ROTEIRO_EXEMPLO);
  return {
    nome: lido.nome ?? 'O Recomeço',
    contexto: {
      objetivo: 'Marcar o recomeço do perfil depois de perder a conta antiga, reafirmando a autoridade no Visagismo.',
      publico: 'Clientes e seguidores antigos e novos interessados em Visagismo e na marca VICTOR ELIAS.',
      tom: lido.tom ?? '',
    },
    blocos: lido.blocos,
  };
}
