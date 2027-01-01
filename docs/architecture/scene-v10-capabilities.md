# Cenas v1.0 — recorte experimental local

A cozinha permanece a cena existente. A lavanderia é um estudo esquemático original com duas camadas selecionáveis, geometria de 800 × 600 e sem preço, acabamento ou publicação. O laboratório usa o renderizador compartilhado; não altera a navegação pública ou o Configurador em produção.

A matriz por cena e capacidade está em [scene-v10-capability-matrix.json](scene-v10-capability-matrix.json). Ela identifica responsável, teste e próximo passo de cada lacuna no laboratório. O teste `tests/scene-capability-matrix.test.mjs` compara as declarações com as cenas locais.

## Verificação e limites

| ID | Evidência do recorte | Lacuna / próximo responsável |
|---|---|---|
| SCN-01 | Identidade, revisão, fonte e capacidades declaradas nos contextos | Engenharia de produto mantém identidade e fontes de próximas cenas |
| SCN-02 | Validação do schema, referências, limites geométricos, catálogo e máscaras; testes negativos | Engenharia de cena verifica fidelidade geométrica e assets finais de cada cena |
| SCN-03 | Sessão troca contexto e descarta estado/cache; preço ausente permanece nulo | Engenharia comercial integra políticas, defaults e preço versionados no fluxo real |
| SCN-04 | Laboratório local renderiza as duas cenas com camadas e seleção | Produto valida futuros assets e capacidades além do estudo |
| SCN-05 | Estudo declara preços e acabamentos indisponíveis, sem valores artificiais | Engenharia valida indisponibilidade no consumidor integrado antes de expor |
| SCN-06 | Testes de troca, cache, máscaras e regressão do Viewer; Chrome local alternou e ocultou camada | Engenharia amplia regressões de máscara e seleção para cada novo recorte |
| SCN-07 | Estudo não exposto ao público ou vendedor | Segurança/produto exigem projeção, acesso e gates hospedados aplicáveis antes de exposição |
| SCN-08 | Matriz de capacidades neste registro e no manifesto do estudo | Engenharia atualiza lacunas e testes a cada capacidade |
| SCN-09 | Máscaras estruturais declaradas por entidade, sem caminho de cozinha no renderizador | Engenharia parametriza demais dependências fixas conforme surgirem |

## Reproduzir

Executar `node --test tests/scene-context.test.mjs app/viewer/scene-adapters.test.mjs` e `node app/tools/test-core.js`. Para inspeção visual, servir a raiz com `python -m http.server 8123 --bind 127.0.0.1` e abrir `http://127.0.0.1:8123/tests/fixtures/scene-lab/index.html`. O laboratório é exclusivamente local. Selecionar uma cena, alternar uma camada e voltar à cozinha.

O teste de navegador local verificou as duas cenas, duas camadas da lavanderia, ocultação e retorno à cozinha. Não comprova exposição hospedada, preço real, autenticação ou homologação de imagens finais.
