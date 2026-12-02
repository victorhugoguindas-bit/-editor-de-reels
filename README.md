# Editor de Reels

**Abrir o app:** https://victorhugoguindas-bit.github.io/-editor-de-reels/

Site que monta um Reels vertical (1080×1920) a partir de um roteiro, direto no navegador.
Os vídeos não são enviados para nenhum servidor: tudo roda no aparelho, com o FFmpeg compilado para a web (ffmpeg.wasm).

## Como usar
1. **Vídeos:** envie os vídeos que podem entrar no Reels (inclusive `.mov` do iPhone).
2. **Roteiro e cenas:** cada bloco do roteiro tem duração, texto na tela e as cenas. Em cada cena escolha o vídeo e o segundo onde ela começa. Deixe a duração em "auto" para dividir o tempo do bloco entre as cenas.
3. **Narração:** envie a gravação da sua voz (áudio ou vídeo). Sem narração, o vídeo sai mudo e a música entra pelo Instagram.
4. **Exportar:** "Gerar Reels" e depois "Baixar vídeo".

O roteiro fica salvo no navegador. Os vídeos não: ao voltar, envie os mesmos arquivos e as cenas se reconectam sozinhas.

## Desenvolvimento
```bash
npm ci
npm run dev
```
`npm run build` gera o site estático em `dist/`. A cada envio para `main`, o GitHub Actions publica o site no GitHub Pages (`.github/workflows/publicar.yml`).

## Medido até agora
Teste com 5 vídeos de iPhone (HEVC) e o roteiro de exemplo de 60 s, num Chromium sem placa de vídeo:
leitura dos 5 vídeos ~20 s; exportação ~3 min 15 s.

## Próximos passos
- Transcrever a narração e ajustar a duração de cada bloco pela fala.
- Legendas automáticas da narração.
- Volume do som original por cena (ex.: risada no carro baixinha por baixo da voz).
- Transições e trilha sonora.
