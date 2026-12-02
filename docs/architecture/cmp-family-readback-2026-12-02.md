# Leitura funcional CMP/TST no desenvolvimento — 2026-12-02

Base: Product `development@2a8aa7b2c287d029df26603f7d30f9c4f831b284`, após squash da PR #839. `main` não foi alterada.

## Limites da leitura

Esta é uma reconciliação seletiva por famílias e contratos. Evidência de fonte ou de um gate não equivale à conclusão do ID, aprovação visual/editorial, publicação ou prova em todos os ambientes. Os estados do registro permanecem parciais quando o DoD integral não foi exercitado.

## CMP-008 — identidade da marca

`app/core/ui-theme.js` tem o mesmo blob em main e development (`8c212061`). Os ativos `logo-light-380.png` e `logo-dark-380.png` também são iguais nas duas refs (`636b0e` e `7b6391`). A leitura da fonte encontrou variação de tema e texto alternativo nos usos públicos, Viewer, Admin, Access e Config. O gate de navegação em development cobre troca de tema para a marca nas quatro rotas públicas e um tamanho estreito; o gate correspondente em main não contém essas verificações.

Isto confirma identidade e parte do comportamento público, mas não conclui dimensões intrínsecas/pixels dos PNGs, fallback em falha, favicon, marcas editoriais, nem leitura em runtime de Admin, Access e Config. Não criar um tamanho/token universal: as molduras e responsabilidades de cada shell continuam diferentes.

## CMP-009 — famílias de botões

O público usa controles de aproximadamente 46 px; o Admin possui controles de 40 px com semântica de botão e variantes próprias. Viewer, Config, controles auxiliares e controles de cena têm contratos diferentes. A semelhança de classe ou aparência não prova equivalência de ação, estado, área-alvo ou contexto. Próxima prova útil: mapa compacto consumidor → ação → estado/variante → gate existente. Não unificar CSS entre shells nesta etapa.

## CMP-010 — feedback de interface

A leitura confirmou propósitos distintos: mensagens de sucesso e erro no Admin têm atualização acessível; bloqueios, fallbacks de Landing e feedback do Viewer têm proprietários e consequências diferentes. Não compartilhar um componente visual antes de mapear propósito, urgência, anúncio assistivo e recuperação. O recorte foi somente leitura de fonte; não houve validação de cada estado em runtime.

## CMP-011 — composição da Landing

Os três benefícios do hero e os quatro itens da faixa de benefícios são conteúdos e composições distintos. Compartilhar o renderer atual não justifica introduzir um framework universal de composição. Preservar a separação; reabrir somente se aparecer duplicação de operações ou divergência concreta de manutenção. O ID segue parcial porque a revisão não prova todo o DoD declarativo ou aprovação visual.

## CMP-012 — carrossel

O controlador mantém token de versão para impedir que uma carga de imagem antiga vença uma seleção mais recente; texto, CTA e disponibilidade ficam sincronizados, com fallback de imagem. O gate browser existente cobre paginação móvel, limite de navegação e independência do header. Ele não exercita corrida de seleção rápida, falha/decode fora de ordem ou disponibilidade do CTA sob falha. Preservar o token e ampliar o gate existente apenas se esses riscos forem a próxima fatia priorizada; sem criar workflow duplicado.

## CMP-013 — painel expansível de “Como funciona”

A PR #839 ampliou o teste existente `tests/ci/public-navigation-semantic-browser.mjs`, sem alteração de runtime ou novo workflow. O gate passou em Chromium e WebKit no SHA exato `5f51d689fb87ca82bf562fcbb77221367faf692f`; a PR foi integrada por squash em `2a8aa7b2c287d029df26603f7d30f9c4f831b284`.

A prova exercita instância única e fechamento inicial, conteúdo do card, `aria-expanded`, troca entre cards na mesma linha e em outra linha, fechamento pelo card ativo, ativação por Espaço com foco mantido e reposicionamento ao reduzir o viewport para 390 px. O caso focado roda uma vez em 768 px e tema claro em cada engine. O painel já usa uma instância e reposicionamento após a linha ativa; a evidência não cobre todos os temas/engines/tamanhos, nem estabilidade visual por screenshot. CMP-013 e a validação permanecem parciais até o restante do DoD ser coberto.

## TST-017, TST-019 e TST-021

- TST-017: geometria e captura visual seguem evidências diferentes; o gate de screenshots da lista de estudos/fundações não prova a interação do painel de economia.
- TST-019: screenshots de referência precisam manter alvo, viewport e estado explícitos; uma captura isolada não prova comportamento nem equivale a aprovação visual geral.
- TST-021: a extensão cobre estados e teclado do painel de economia. Permanecem fora desta fatia: nomes acessíveis, fullscreen, hotspots, seleção de módulo, feedback de publicação, mensagens de erro/status, tema, navegação privada e controles Admin desabilitados.

Não foi criada uma suíte ou workflow adicional. O próximo passo de TST deve selecionar uma lacuna que ainda não seja coberta pelos gates existentes e adicionar asserts ao gate proprietário.

## Decisões e próximos passos

1. Manter CMP-008 a CMP-013 e TST-017/TST-019/TST-021 como parciais, com as lacunas acima explícitas.
2. Manter famílias de botões, feedback e composições separadas até existir contrato comum demonstrável.
3. Fazer a próxima fatia de código em um gate existente, não em um workflow duplicado; escolher uma corrida do carrossel ou completar o DoD do painel conforme o impacto observado.
4. Nenhuma conclusão sobre `main`, aprovação editorial ou Produção decorre desta leitura.
