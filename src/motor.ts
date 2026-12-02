import { FFmpeg, type FFFSType } from '@ffmpeg/ffmpeg';
import coreURL from '@ffmpeg/core?url';
import wasmURL from '@ffmpeg/core/wasm?url';
import { ALTURA, LARGURA, textoParaPng } from './texto';
import type { Bloco, Clipe } from './tipos';

const QPS = 30;
const WORKERFS = 'WORKERFS' as FFFSType;

let instancia: Promise<FFmpeg> | null = null;
/** Fila: o FFmpeg do navegador roda um comando por vez. */
let fila: Promise<unknown> = Promise.resolve();

function carregar(): Promise<FFmpeg> {
  instancia ??= (async () => {
    const ff = new FFmpeg();
    await ff.load({ coreURL, wasmURL });
    return ff;
  })().catch((erro) => {
    instancia = null;
    throw erro;
  });
  return instancia;
}

function naFila<T>(tarefa: (ff: FFmpeg) => Promise<T>): Promise<T> {
  const proxima = fila.then(async () => tarefa(await carregar()));
  fila = proxima.catch(() => undefined);
  return proxima;
}

/** Interrompe o que estiver rodando. O próximo uso carrega o motor de novo. */
export async function cancelar(): Promise<void> {
  const atual = instancia;
  instancia = null;
  fila = Promise.resolve();
  if (atual) (await atual).terminate();
}

/** Monta o arquivo da pessoa no motor sem copiar os bytes para a memória. */
async function comArquivo<T>(ff: FFmpeg, arquivo: File, uso: (caminho: string) => Promise<T>): Promise<T> {
  const pasta = `/in-${Math.random().toString(36).slice(2, 8)}`;
  const extensao = (arquivo.name.match(/\.[a-z0-9]+$/i)?.[0] ?? '').toLowerCase();
  const copia = new File([arquivo], `arquivo${extensao}`, { type: arquivo.type });
  await ff.createDir(pasta);
  await ff.mount(WORKERFS, { files: [copia] }, pasta);
  try {
    return await uso(`${pasta}/${copia.name}`);
  } finally {
    await ff.unmount(pasta);
    await ff.deleteDir(pasta);
  }
}

async function execComLog(ff: FFmpeg, args: string[]): Promise<{ codigo: number; log: string }> {
  const linhas: string[] = [];
  const ouvir = ({ message }: { message: string }) => linhas.push(message);
  ff.on('log', ouvir);
  try {
    const codigo = await ff.exec(args);
    return { codigo, log: linhas.join('\n') };
  } finally {
    ff.off('log', ouvir);
  }
}

export interface InfoMidia {
  duracao: number | null;
  temAudio: boolean;
  temVideo: boolean;
}

export function analisar(arquivo: File): Promise<InfoMidia> {
  return naFila((ff) => comArquivo(ff, arquivo, async (caminho) => {
    // Sem saída, o FFmpeg só descreve o arquivo (e termina com erro, o que é esperado).
    const { log } = await execComLog(ff, ['-hide_banner', '-i', caminho]);
    const m = log.match(/Duration:\s*(\d+):(\d+):(\d+(?:\.\d+)?)/);
    return {
      duracao: m ? Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3]) : null,
      temAudio: /Stream #.*Audio:/.test(log),
      temVideo: /Stream #.*Video:/.test(log),
    };
  }));
}

export function miniatura(arquivo: File, segundo: number): Promise<string | null> {
  return naFila((ff) => comArquivo(ff, arquivo, async (caminho) => {
    const saida = `/mini-${Math.random().toString(36).slice(2, 8)}.jpg`;
    const codigo = await ff.exec(['-ss', segundo.toFixed(2), '-i', caminho, '-frames:v', '1',
      '-vf', 'scale=240:-2', '-q:v', '5', saida]);
    if (codigo !== 0) return null;
    const dados = (await ff.readFile(saida)) as Uint8Array;
    await ff.deleteFile(saida);
    return URL.createObjectURL(new Blob([dados as BlobPart], { type: 'image/jpeg' }));
  }));
}

/** Uma cena já resolvida: clipe, início e duração exatos. */
export interface TrechoFinal {
  clipe: Clipe;
  entrada: number;
  duracao: number;
  bloco: Bloco;
}

export interface Progresso {
  etapa: string;
  fracao: number;
}

/**
 * Monta o Reels: cada cena vira um trecho vertical 1080x1920 com o texto do bloco por cima;
 * depois os trechos são emendados e a narração entra como áudio.
 */
export function renderizar(
  trechos: TrechoFinal[],
  narracao: File | null,
  aoProgredir: (p: Progresso) => void,
): Promise<Blob> {
  return naFila(async (ff) => {
    const total = trechos.length + 1;
    const temporarios: string[] = [];
    let passo = 0;
    const ouvirProgresso = ({ progress }: { progress: number }) =>
      aoProgredir({ etapa: `Cena ${Math.min(passo + 1, trechos.length)} de ${trechos.length}`,
        fracao: (passo + Math.max(0, Math.min(1, progress))) / total });
    ff.on('progress', ouvirProgresso);

    try {
      const pngs = new Map<string, string>();
      for (const t of trechos) {
        if (!t.bloco.textoTela.trim() || pngs.has(t.bloco.id)) continue;
        const caminho = `/texto-${t.bloco.id}.png`;
        await ff.writeFile(caminho, await textoParaPng(t.bloco.textoTela, t.bloco.posicao));
        temporarios.push(caminho);
        pngs.set(t.bloco.id, caminho);
      }

      const escala = `scale=${LARGURA}:${ALTURA}:force_original_aspect_ratio=increase,` +
        `crop=${LARGURA}:${ALTURA},setsar=1,fps=${QPS}`;
      const nomes: string[] = [];
      for (const [i, t] of trechos.entries()) {
        passo = i;
        aoProgredir({ etapa: `Cena ${i + 1} de ${trechos.length}`, fracao: i / total });
        const saida = `/cena-${i}.mp4`;
        const png = pngs.get(t.bloco.id);
        const { codigo, log } = await comArquivo(ff, t.clipe.arquivo, (caminho) => execComLog(ff, [
          '-ss', t.entrada.toFixed(3), '-t', t.duracao.toFixed(3), '-i', caminho,
          ...(png ? ['-i', png] : []),
          // tpad repete o último quadro se o clipe acabar antes da duração pedida.
          '-filter_complex', png
            ? `[0:v]${escala},tpad=stop_mode=clone:stop_duration=${t.duracao.toFixed(3)}[b];[b][1:v]overlay=0:0,format=yuv420p[v]`
            : `[0:v]${escala},tpad=stop_mode=clone:stop_duration=${t.duracao.toFixed(3)},format=yuv420p[v]`,
          '-map', '[v]', '-t', t.duracao.toFixed(3), '-an',
          '-c:v', 'libx264', '-preset', 'ultrafast', '-crf', '24', '-r', String(QPS), saida,
        ]));
        if (codigo !== 0) throw new Error(`Falha na cena ${i + 1} (${t.clipe.nome}).\n${log.slice(-800)}`);
        temporarios.push(saida);
        nomes.push(saida);
      }

      passo = trechos.length;
      aoProgredir({ etapa: 'Juntando as cenas e a narração', fracao: trechos.length / total });
      await ff.writeFile('/lista.txt', nomes.map((n) => `file '${n}'`).join('\n'));
      temporarios.push('/lista.txt');
      const emendado = '/emendado.mp4';
      let r = await execComLog(ff, ['-f', 'concat', '-safe', '0', '-i', '/lista.txt', '-c', 'copy', emendado]);
      if (r.codigo !== 0) throw new Error(`Falha ao juntar as cenas.\n${r.log.slice(-800)}`);
      temporarios.push(emendado);

      const final = '/reels.mp4';
      if (narracao) {
        r = await comArquivo(ff, narracao, (caminho) => execComLog(ff, [
          '-i', emendado, '-i', caminho, '-map', '0:v', '-map', '1:a:0',
          '-c:v', 'copy', '-af', 'apad', '-c:a', 'aac', '-b:a', '192k', '-shortest',
          '-movflags', '+faststart', final,
        ]));
      } else {
        r = await execComLog(ff, ['-i', emendado, '-c', 'copy', '-movflags', '+faststart', final]);
      }
      if (r.codigo !== 0) throw new Error(`Falha ao gerar o vídeo final.\n${r.log.slice(-800)}`);
      const dados = (await ff.readFile(final)) as Uint8Array;
      await ff.deleteFile(final);
      aoProgredir({ etapa: 'Pronto', fracao: 1 });
      return new Blob([dados as BlobPart], { type: 'video/mp4' });
    } finally {
      ff.off('progress', ouvirProgresso);
      for (const caminho of temporarios) await ff.deleteFile(caminho).catch(() => undefined);
    }
  });
}
