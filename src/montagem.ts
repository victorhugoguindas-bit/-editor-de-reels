import type { TrechoFinal } from './motor';
import type { Bloco, Clipe } from './tipos';

export interface Plano {
  trechos: TrechoFinal[];
  duracaoTotal: number;
  erros: string[];
  avisos: string[];
}

/**
 * Transforma o roteiro em trechos exatos. É o único lugar que decide quanto tempo
 * cada cena dura, para a tela e a exportação mostrarem sempre a mesma conta.
 */
export function planejar(blocos: Bloco[], clipes: Clipe[]): Plano {
  const porChave = new Map(clipes.map((c) => [c.chave, c]));
  const plano: Plano = { trechos: [], duracaoTotal: 0, erros: [], avisos: [] };

  for (const [i, bloco] of blocos.entries()) {
    const nome = `Bloco ${i + 1} (${bloco.titulo || 'sem título'})`;
    const cenas = bloco.cenas.filter((c) => c.chaveClipe);
    if (cenas.length === 0) {
      plano.erros.push(`${nome}: escolha pelo menos uma cena.`);
      continue;
    }
    const semArquivo = cenas.filter((c) => !porChave.has(c.chaveClipe!));
    if (semArquivo.length) {
      plano.erros.push(`${nome}: ${semArquivo.length} cena(s) usam um vídeo que não está carregado. Envie o vídeo de novo.`);
      continue;
    }
    const fixas = cenas.reduce((soma, c) => soma + (c.duracao ?? 0), 0);
    const automaticas = cenas.filter((c) => c.duracao === null).length;
    const restante = bloco.duracao - fixas;
    if (automaticas > 0 && restante < 0.5 * automaticas) {
      plano.erros.push(`${nome}: as durações fixas (${fixas.toFixed(1)} s) não deixam tempo para as cenas automáticas. Aumente o bloco ou reduza as cenas.`);
      continue;
    }
    if (automaticas === 0 && Math.abs(restante) > 0.05) {
      plano.avisos.push(`${nome}: as cenas somam ${fixas.toFixed(1)} s, mas o bloco tem ${bloco.duracao} s. Vale o tempo das cenas.`);
    }
    const parteAuto = automaticas ? restante / automaticas : 0;

    for (const cena of cenas) {
      const clipe = porChave.get(cena.chaveClipe!)!;
      const duracao = cena.duracao ?? parteAuto;
      if (clipe.duracao !== null && cena.entrada + duracao > clipe.duracao + 0.05) {
        plano.avisos.push(`${nome}: a cena de "${clipe.nome}" passa do fim do vídeo (${clipe.duracao.toFixed(1)} s); a última imagem fica congelada.`);
      }
      plano.trechos.push({ clipe, entrada: cena.entrada, duracao, bloco });
      plano.duracaoTotal += duracao;
    }
  }
  return plano;
}
