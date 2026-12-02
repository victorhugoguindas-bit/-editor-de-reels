/** Um vídeo enviado pela pessoa. O arquivo nunca sai do navegador. */
export interface Clipe {
  id: string;
  /** Chave estável (nome + tamanho) para reconectar o arquivo depois de recarregar a página. */
  chave: string;
  arquivo: File;
  nome: string;
  duracao: number | null;
  temAudio: boolean;
  miniatura: string | null;
}

/** Um trecho de um clipe usado dentro de um bloco do roteiro. */
export interface Cena {
  id: string;
  chaveClipe: string | null;
  /** Segundo do clipe onde a cena começa. */
  entrada: number;
  /** Duração fixa em segundos; null divide o tempo restante do bloco entre as cenas automáticas. */
  duracao: number | null;
}

export type Posicao = 'topo' | 'centro' | 'baixo';

/** Um bloco do roteiro: um trecho de tempo com narração, texto na tela e cenas. */
export interface Bloco {
  id: string;
  titulo: string;
  duracao: number;
  narracao: string;
  /** O que o roteiro pede que apareça na tela (orientação para escolher as cenas). */
  planoCenas: string;
  textoTela: string;
  posicao: Posicao;
  cenas: Cena[];
}

export interface Contexto {
  objetivo: string;
  publico: string;
  tom: string;
}

export interface Projeto {
  nome: string;
  contexto: Contexto;
  blocos: Bloco[];
}
