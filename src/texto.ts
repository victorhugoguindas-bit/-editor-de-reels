import type { Posicao } from './tipos';

export const LARGURA = 1080;
export const ALTURA = 1920;

function quebrarLinhas(ctx: CanvasRenderingContext2D, texto: string, larguraMax: number): string[] {
  const linhas: string[] = [];
  for (const paragrafo of texto.split('\n')) {
    let atual = '';
    for (const palavra of paragrafo.split(/\s+/).filter(Boolean)) {
      const teste = atual ? `${atual} ${palavra}` : palavra;
      if (ctx.measureText(teste).width > larguraMax && atual) {
        linhas.push(atual);
        atual = palavra;
      } else {
        atual = teste;
      }
    }
    linhas.push(atual);
  }
  return linhas;
}

/**
 * Desenha o texto da tela numa imagem transparente do tamanho do Reels.
 * Feito no navegador (e não no FFmpeg) para usar a fonte da web sem embutir arquivos de fonte.
 */
export async function textoParaPng(texto: string, posicao: Posicao): Promise<Uint8Array> {
  const tamanho = 72;
  const fonte = `800 ${tamanho}px Montserrat, "Helvetica Neue", Arial, sans-serif`;
  try {
    await document.fonts.load(fonte);
  } catch {
    // Sem a fonte da web, usa a fonte reserva.
  }
  const canvas = document.createElement('canvas');
  canvas.width = LARGURA;
  canvas.height = ALTURA;
  const ctx = canvas.getContext('2d')!;
  ctx.font = fonte;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  const linhas = quebrarLinhas(ctx, texto.toUpperCase(), LARGURA - 160);
  const entrelinha = tamanho * 1.2;
  const alturaBloco = linhas.length * entrelinha;
  // Zona segura: o Instagram cobre o topo e a parte de baixo com botões e legenda.
  const centroY = posicao === 'topo' ? 380 : posicao === 'centro' ? ALTURA / 2 : 1320;
  let y = centroY - alturaBloco / 2 + entrelinha / 2;

  ctx.shadowColor = 'rgba(0,0,0,0.75)';
  ctx.shadowBlur = 18;
  ctx.lineJoin = 'round';
  for (const linha of linhas) {
    ctx.lineWidth = 10;
    ctx.strokeStyle = 'rgba(0,0,0,0.55)';
    ctx.strokeText(linha, LARGURA / 2, y);
    ctx.fillStyle = '#ffffff';
    ctx.fillText(linha, LARGURA / 2, y);
    y += entrelinha;
  }

  const blob = await new Promise<Blob>((ok, falha) =>
    canvas.toBlob((b) => (b ? ok(b) : falha(new Error('Falha ao desenhar o texto.'))), 'image/png'));
  return new Uint8Array(await blob.arrayBuffer());
}
