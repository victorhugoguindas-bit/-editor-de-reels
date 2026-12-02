import type { Bloco, Projeto } from './tipos';

export function novoId(): string {
  return Math.random().toString(36).slice(2, 10);
}

function bloco(titulo: string, duracao: number, narracao: string, textoTela = ''): Bloco {
  return { id: novoId(), titulo, duracao, narracao, textoTela, posicao: 'baixo', cenas: [] };
}

/** Roteiro de exemplo: "O Recomeço" (Reels manifesto, ~60 s). */
export function roteiroExemplo(): Projeto {
  return {
    nome: 'O Recomeço',
    blocos: [
      bloco('A pausa e a reflexão', 8,
        'A vida não é uma linha reta. Às vezes, o algoritmo tenta desligar o que a gente levou tempo pra construir... Mas conta uma coisa: você já viu uma história boa sem um momento de pausa?'),
      bloco('A trajetória e as conquistas', 12,
        'Nesse tempo parado, eu olhei pra tudo o que foi feito até aqui. As conquistas, os prêmios, as viagens, as pessoas que caminham do meu lado... E percebi uma coisa fundamental.'),
      bloco('O visagismo e o propósito', 15,
        'O digital é só uma vitrine. O que é de verdade fica no conhecimento, na técnica e na transformação que o Visagismo entrega na vida de cada cliente. A minha identidade ninguém apaga.'),
      bloco('A filosofia e a promessa', 15,
        'Recomeçar não é voltar ao zero. É continuar de onde parou, mas com muito mais força e clareza. Eu não vou parar.'),
      bloco('Chamada para ação', 10,
        'Bem-vindo à nova era da marca Victor Elias. Segue o perfil, compartilha e faz parte desse recomeço comigo.',
        '@victorelias\nNovo perfil'),
    ],
  };
}

export function projetoVazio(): Projeto {
  return { nome: 'Novo vídeo', blocos: [bloco('Bloco 1', 8, '')] };
}
