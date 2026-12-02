import './estilo.css';
import { analisar, cancelar, miniatura, renderizar } from './motor';
import { planejar } from './montagem';
import { lerRoteiro, normalizarProjeto, novoBloco, novoId, projetoVazio, roteiroExemplo } from './roteiro';
import type { Bloco, Cena, Clipe, Contexto, Posicao, Projeto } from './tipos';

const CHAVE_SALVO = 'editor-de-reels:projeto';

// ---------- Estado ----------
let projeto: Projeto = lerProjetoSalvo() ?? roteiroExemplo();
const clipes: Clipe[] = [];
let narracao: { arquivo: File; duracao: number | null } | null = null;
let exportando = false;
let resultado: { url: string; tamanho: number } | null = null;
let progresso = { etapa: '', fracao: 0 };
let erroExportacao = '';
const miniaturasCena = new Map<string, string | null>();
let roteiroColado = '';

function lerProjetoSalvo(): Projeto | null {
  try {
    const bruto = localStorage.getItem(CHAVE_SALVO);
    if (!bruto) return null;
    const dados = JSON.parse(bruto) as Projeto;
    return Array.isArray(dados?.blocos) ? normalizarProjeto(dados) : null;
  } catch {
    return null;
  }
}

function salvar(): void {
  try {
    localStorage.setItem(CHAVE_SALVO, JSON.stringify(projeto));
  } catch {
    // Sem armazenamento local, o roteiro só vale nesta aba.
  }
}

// ---------- Ajudantes de DOM ----------
type Filho = Node | string | null | undefined | false;
function h<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  props: Partial<Record<string, unknown>> = {},
  ...filhos: Filho[]
): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v === undefined || v === null || v === false) continue;
    if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v as EventListener);
    else if (k === 'className') el.className = String(v);
    else if (k in el) (el as unknown as Record<string, unknown>)[k] = v;
    else el.setAttribute(k, String(v));
  }
  for (const f of filhos) if (f) el.append(f);
  return el;
}

const seg = (s: number | null) => (s === null ? '?' : `${s.toFixed(1).replace('.0', '')} s`);
const rotuloClipe = (c: Clipe) => `Vídeo ${clipes.indexOf(c) + 1}`;

// ---------- Ações ----------
async function adicionarClipes(arquivos: FileList | null): Promise<void> {
  if (!arquivos) return;
  for (const arquivo of Array.from(arquivos)) {
    const chave = `${arquivo.name}|${arquivo.size}`;
    if (clipes.some((c) => c.chave === chave)) continue;
    const clipe: Clipe = { id: novoId(), chave, arquivo, nome: arquivo.name, duracao: null, temAudio: false, miniatura: null };
    clipes.push(clipe);
    desenhar();
    try {
      const info = await analisar(arquivo);
      clipe.duracao = info.duracao;
      clipe.temAudio = info.temAudio;
      clipe.miniatura = await miniatura(arquivo, Math.min(1, (info.duracao ?? 1) / 2));
    } catch (erro) {
      console.error(erro);
    }
    desenhar();
  }
}

async function definirNarracao(arquivos: FileList | null): Promise<void> {
  const arquivo = arquivos?.[0];
  if (!arquivo) return;
  narracao = { arquivo, duracao: null };
  desenhar();
  const info = await analisar(arquivo);
  if (!info.temAudio) {
    alert('Esse arquivo não tem som. Envie a gravação da narração.');
    narracao = null;
  } else if (narracao?.arquivo === arquivo) {
    narracao.duracao = info.duracao;
  }
  desenhar();
}

function aplicarRoteiro(): void {
  const lido = lerRoteiro(roteiroColado);
  if (lido.blocos.length === 0) {
    alert('Não encontrei blocos. Marque cada parte com o tempo, por exemplo: [00:00 - 00:08] A pausa, e depois "Cenas:" e "Narração:".');
    return;
  }
  const comCenas = projeto.blocos.some((b) => b.cenas.length > 0);
  if (comCenas && !confirm(`Encontrei ${lido.blocos.length} blocos. Substituir os blocos atuais? As cenas já escolhidas ficam nos blocos de mesma posição.`)) return;
  mudarProjeto(() => {
    lido.blocos.forEach((b, i) => { b.cenas = projeto.blocos[i]?.cenas ?? []; });
    projeto.blocos = lido.blocos;
    if (lido.nome) projeto.nome = lido.nome;
    if (lido.tom && !projeto.contexto.tom) projeto.contexto.tom = lido.tom;
  });
  roteiroColado = '';
  desenhar();
  document.getElementById('montagem')?.scrollIntoView({ behavior: 'smooth' });
}

function mudarProjeto(mudanca: () => void, redesenhar = true): void {
  mudanca();
  salvar();
  resultado = null;
  if (redesenhar) desenhar();
  else atualizarResumo();
}

function mover<T>(lista: T[], i: number, delta: number): void {
  const j = i + delta;
  if (j < 0 || j >= lista.length) return;
  [lista[i], lista[j]] = [lista[j], lista[i]];
}

async function atualizarMiniaturaCena(cena: Cena): Promise<void> {
  const clipe = clipes.find((c) => c.chave === cena.chaveClipe);
  if (!clipe) return;
  const chave = `${clipe.chave}@${cena.entrada}`;
  if (miniaturasCena.has(chave)) return;
  miniaturasCena.set(chave, null);
  miniaturasCena.set(chave, await miniatura(clipe.arquivo, cena.entrada));
  desenhar();
}

async function exportar(): Promise<void> {
  const plano = planejar(projeto.blocos, clipes);
  if (plano.erros.length) return;
  exportando = true;
  erroExportacao = '';
  if (resultado) URL.revokeObjectURL(resultado.url);
  resultado = null;
  progresso = { etapa: 'Carregando o motor de vídeo (só na primeira vez demora)', fracao: 0 };
  desenhar();
  try {
    const blob = await renderizar(plano.trechos, narracao?.arquivo ?? null, (p) => {
      progresso = p;
      atualizarProgresso();
    });
    resultado = { url: URL.createObjectURL(blob), tamanho: blob.size };
  } catch (erro) {
    erroExportacao = exportando ? String(erro instanceof Error ? erro.message : erro) : '';
  } finally {
    exportando = false;
    desenhar();
  }
}

async function cancelarExportacao(): Promise<void> {
  exportando = false;
  await cancelar();
  desenhar();
}

// ---------- Desenho ----------
const app = document.querySelector<HTMLDivElement>('#app')!;

function desenhar(): void {
  const rolagem = window.scrollY;
  app.replaceChildren(
    h('header', { className: 'topo' },
      h('div', { className: 'marca' },
        h('img', { src: './logo.png', alt: 'Victor Elias', className: 'logo' }),
        h('div', {},
          h('p', { className: 'sobretitulo' }, 'Studio'),
          h('h1', {}, 'Reels'),
          h('p', { className: 'sub' }, 'Do roteiro ao vídeo vertical. Seus vídeos não saem do seu aparelho.'))),
      h('div', { className: 'acoes' },
        h('button', { className: 'secundario', onclick: () => confirm('Trocar pelo roteiro "O Recomeço"? O roteiro atual será substituído.') && mudarProjeto(() => { projeto = roteiroExemplo(); }) }, 'Roteiro de exemplo'),
        h('button', { className: 'secundario', onclick: () => confirm('Começar um roteiro vazio? O roteiro atual será substituído.') && mudarProjeto(() => { projeto = projetoVazio(); }) }, 'Roteiro vazio'))),
    secaoVideos(),
    secaoContexto(),
    secaoRoteiro(),
    secaoNarracao(),
    secaoExportar(),
  );
  window.scrollTo(0, rolagem);
}

function secaoVideos(): HTMLElement {
  return h('section', {},
    h('h2', {}, h('span', { className: 'num' }, '1'), 'Vídeos'),
    h('p', { className: 'dica' }, 'Envie todos os vídeos que podem entrar no Reels. Eles são numerados na ordem em que chegam.'),
    h('label', { className: 'envio' },
      h('input', { type: 'file', accept: 'video/*,.mov', multiple: true, onchange: (e: Event) => adicionarClipes((e.target as HTMLInputElement).files) }),
      'Escolher vídeos'),
    h('div', { className: 'grade' }, ...clipes.map((c) =>
      h('figure', { className: 'clipe' },
        c.miniatura ? h('img', { src: c.miniatura, alt: '' }) : h('div', { className: 'carregando' }, 'lendo…'),
        h('figcaption', {},
          h('strong', {}, rotuloClipe(c)), ' · ', seg(c.duracao),
          h('small', { title: c.nome }, c.nome))))),
  );
}

function campoContexto(rotulo: string, chave: keyof Contexto, dica: string): HTMLElement {
  return h('label', { className: 'campo largo' }, rotulo,
    h('textarea', { rows: 2, value: projeto.contexto[chave], placeholder: dica,
      oninput: (e: Event) => mudarProjeto(() => { projeto.contexto[chave] = (e.target as HTMLTextAreaElement).value; }, false) }));
}

function secaoContexto(): HTMLElement {
  return h('section', {},
    h('h2', {}, h('span', { className: 'num' }, '2'), 'Contexto e roteiro'),
    h('div', { className: 'linha' },
      h('label', { className: 'campo largo' }, 'Nome do vídeo',
        h('input', { value: projeto.nome, oninput: (e: Event) => mudarProjeto(() => { projeto.nome = (e.target as HTMLInputElement).value; }, false) })),
      campoContexto('Objetivo', 'objetivo', 'Para que serve este vídeo?'),
      campoContexto('Público', 'publico', 'Para quem é este vídeo?'),
      campoContexto('Tom e estilo', 'tom', 'Ex.: cinematográfico, inspirador, ritmo rápido')),
    h('label', { className: 'campo largo' }, 'Colar roteiro',
      h('textarea', { rows: 8, value: roteiroColado,
        placeholder: '[00:00 - 00:08] A pausa\n * Cenas: você caminhando, pensativo...\n * Narração: "A vida não é uma linha reta..."',
        oninput: (e: Event) => { roteiroColado = (e.target as HTMLTextAreaElement).value; } })),
    h('p', { className: 'dica' }, 'Cada parte começa com o tempo entre colchetes. O app separa os blocos, a duração, as cenas pedidas, a narração e o texto na tela.'),
    h('button', { className: 'secundario', onclick: aplicarRoteiro }, 'Separar em blocos'),
  );
}

function secaoRoteiro(): HTMLElement {
  return h('section', { id: 'montagem' },
    h('h2', {}, h('span', { className: 'num' }, '3'), 'Montagem'),
    h('p', { className: 'dica' }, 'Para cada bloco, escolha as cenas dos seus vídeos.'),
    ...projeto.blocos.map((b, i) => cartaoBloco(b, i)),
    h('button', { className: 'secundario', onclick: () => mudarProjeto(() => projeto.blocos.push(novoBloco(`Bloco ${projeto.blocos.length + 1}`, 8))) }, '+ Bloco'),
  );
}

function cartaoBloco(b: Bloco, i: number): HTMLElement {
  const blocos = projeto.blocos;
  const inicio = blocos.slice(0, i).reduce((s, x) => s + x.duracao, 0);
  return h('article', { className: 'bloco' },
    h('div', { className: 'bloco-topo' },
      h('span', { className: 'tempo' }, `${seg(inicio)} → ${seg(inicio + b.duracao)}`),
      h('input', { className: 'titulo', value: b.titulo, 'aria-label': 'Título do bloco', oninput: (e: Event) => mudarProjeto(() => { b.titulo = (e.target as HTMLInputElement).value; }, false) }),
      h('div', { className: 'mini-acoes' },
        h('button', { title: 'Subir', onclick: () => mudarProjeto(() => mover(blocos, i, -1)) }, '↑'),
        h('button', { title: 'Descer', onclick: () => mudarProjeto(() => mover(blocos, i, 1)) }, '↓'),
        h('button', { title: 'Apagar bloco', onclick: () => confirm(`Apagar o bloco "${b.titulo}"?`) && mudarProjeto(() => blocos.splice(i, 1)) }, '✕'))),
    h('div', { className: 'linha' },
      h('label', { className: 'campo curto' }, 'Duração (s)',
        h('input', { type: 'number', min: '1', step: '0.5', value: String(b.duracao), onchange: (e: Event) => mudarProjeto(() => { b.duracao = Math.max(1, Number((e.target as HTMLInputElement).value) || 1); }) })),
      h('label', { className: 'campo' }, 'Texto na tela (opcional)',
        h('textarea', { rows: 2, value: b.textoTela, placeholder: 'Ex.: @victorelias', oninput: (e: Event) => mudarProjeto(() => { b.textoTela = (e.target as HTMLTextAreaElement).value; }, false) })),
      h('label', { className: 'campo curto' }, 'Posição',
        h('select', { onchange: (e: Event) => mudarProjeto(() => { b.posicao = (e.target as HTMLSelectElement).value as Posicao; }, false) },
          ...(['topo', 'centro', 'baixo'] as const).map((p) => h('option', { value: p, selected: b.posicao === p }, p))))),
    b.planoCenas && h('p', { className: 'plano' }, h('strong', {}, 'O roteiro pede: '), b.planoCenas),
    h('details', {},
      h('summary', {}, 'Narração deste bloco'),
      h('textarea', { rows: 3, value: b.narracao, oninput: (e: Event) => mudarProjeto(() => { b.narracao = (e.target as HTMLTextAreaElement).value; }, false) })),
    h('div', { className: 'cenas' }, ...b.cenas.map((c, j) => linhaCena(b, c, j))),
    h('button', { className: 'secundario pequeno', disabled: clipes.length === 0, onclick: () => mudarProjeto(() => b.cenas.push({ id: novoId(), chaveClipe: clipes[0]?.chave ?? null, entrada: 0, duracao: null })) },
      clipes.length ? '+ Cena' : 'Envie vídeos para adicionar cenas'),
  );
}

function linhaCena(b: Bloco, c: Cena, j: number): HTMLElement {
  const clipe = clipes.find((x) => x.chave === c.chaveClipe);
  const chaveMini = clipe ? `${clipe.chave}@${c.entrada}` : '';
  if (clipe && !miniaturasCena.has(chaveMini)) void atualizarMiniaturaCena(c);
  const mini = miniaturasCena.get(chaveMini) ?? clipe?.miniatura ?? null;
  return h('div', { className: 'cena' },
    mini ? h('img', { src: mini, alt: '' }) : h('div', { className: 'mini-vazia' }),
    h('label', { className: 'campo' }, 'Vídeo',
      h('select', { onchange: (e: Event) => mudarProjeto(() => { c.chaveClipe = (e.target as HTMLSelectElement).value; c.entrada = 0; }) },
        !clipe && h('option', { value: '', selected: true }, c.chaveClipe ? 'vídeo não carregado' : 'escolha'),
        ...clipes.map((x) => h('option', { value: x.chave, selected: x === clipe }, `${rotuloClipe(x)} (${seg(x.duracao)})`)))),
    h('label', { className: 'campo curto' }, 'Começa em (s)',
      h('input', { type: 'number', min: '0', step: '0.1', value: String(c.entrada), onchange: (e: Event) => mudarProjeto(() => { c.entrada = Math.max(0, Number((e.target as HTMLInputElement).value) || 0); }) })),
    h('label', { className: 'campo curto' }, 'Dura (s)',
      h('input', { type: 'number', min: '0.3', step: '0.1', value: c.duracao === null ? '' : String(c.duracao), placeholder: 'auto', onchange: (e: Event) => mudarProjeto(() => { const v = (e.target as HTMLInputElement).value; c.duracao = v === '' ? null : Math.max(0.3, Number(v)); }) })),
    h('div', { className: 'mini-acoes' },
      h('button', { title: 'Subir', onclick: () => mudarProjeto(() => mover(b.cenas, j, -1)) }, '↑'),
      h('button', { title: 'Descer', onclick: () => mudarProjeto(() => mover(b.cenas, j, 1)) }, '↓'),
      h('button', { title: 'Remover cena', onclick: () => mudarProjeto(() => b.cenas.splice(j, 1)) }, '✕')),
  );
}

function secaoNarracao(): HTMLElement {
  return h('section', {},
    h('h2', {}, h('span', { className: 'num' }, '4'), 'Narração'),
    h('p', { className: 'dica' }, 'Grave o texto inteiro de uma vez, num lugar silencioso. Pode ser áudio ou vídeo; só o som é usado. Sem narração, o Reels sai sem som e você coloca a música no Instagram.'),
    h('label', { className: 'envio' },
      h('input', { type: 'file', accept: 'audio/*,video/*,.m4a,.mov', onchange: (e: Event) => definirNarracao((e.target as HTMLInputElement).files) }),
      narracao ? 'Trocar narração' : 'Escolher narração'),
    narracao && h('p', {}, `${narracao.arquivo.name} · ${seg(narracao.duracao)} `,
      h('button', { className: 'secundario pequeno', onclick: () => { narracao = null; resultado = null; desenhar(); } }, 'Remover')),
  );
}

function secaoExportar(): HTMLElement {
  const plano = planejar(projeto.blocos, clipes);
  const avisos = [...plano.avisos];
  if (narracao?.duracao && Math.abs(narracao.duracao - plano.duracaoTotal) > 1) {
    avisos.push(narracao.duracao > plano.duracaoTotal
      ? `A narração (${seg(narracao.duracao)}) é mais longa que o vídeo (${seg(plano.duracaoTotal)}); o fim dela será cortado. Aumente a duração dos blocos.`
      : `A narração (${seg(narracao.duracao)}) acaba antes do vídeo (${seg(plano.duracaoTotal)}); o fim fica sem voz.`);
  }
  return h('section', { id: 'exportar' },
    h('h2', {}, h('span', { className: 'num' }, '5'), 'Exportar'),
    h('p', { id: 'resumo' }, resumoTexto()),
    plano.erros.length > 0 && h('ul', { className: 'erros' }, ...plano.erros.map((e) => h('li', {}, e))),
    avisos.length > 0 && h('ul', { className: 'avisos' }, ...avisos.map((e) => h('li', {}, e))),
    exportando
      ? h('div', {},
        h('div', { className: 'barra' }, h('div', { id: 'barra', style: `width:${Math.round(progresso.fracao * 100)}%` })),
        h('p', { id: 'etapa' }, progresso.etapa),
        h('button', { className: 'secundario', onclick: cancelarExportacao }, 'Cancelar'))
      : h('button', { className: 'principal', disabled: plano.erros.length > 0, onclick: exportar }, 'Gerar Reels'),
    erroExportacao && h('pre', { className: 'erros' }, erroExportacao),
    resultado && h('div', { className: 'resultado' },
      h('video', { src: resultado.url, controls: true, playsInline: true }),
      h('a', { className: 'principal', href: resultado.url, download: `${nomeArquivo()}.mp4` },
        `Baixar vídeo (${(resultado.tamanho / 1048576).toFixed(1)} MB)`)),
  );
}

function nomeArquivo(): string {
  return (projeto.nome || 'reels').normalize('NFD').replace(/[̀-ͯ]/g, '')
    .toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'reels';
}

function resumoTexto(): string {
  const plano = planejar(projeto.blocos, clipes);
  const cenas = projeto.blocos.reduce((s, b) => s + b.cenas.length, 0);
  return `${projeto.blocos.length} blocos · ${cenas} cenas · duração ${seg(plano.duracaoTotal)} · 1080×1920 vertical`;
}

function atualizarResumo(): void {
  const el = document.getElementById('resumo');
  if (el) el.textContent = resumoTexto();
}

function atualizarProgresso(): void {
  const barra = document.getElementById('barra');
  const etapa = document.getElementById('etapa');
  if (barra) barra.style.width = `${Math.round(progresso.fracao * 100)}%`;
  if (etapa) etapa.textContent = progresso.etapa;
}

desenhar();
