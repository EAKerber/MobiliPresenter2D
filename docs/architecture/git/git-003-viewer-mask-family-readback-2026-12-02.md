# GIT-003 — Viewer, cena e fallback de máscaras
**Captura:** 2026-12-02
**Repositório:** EAKerber/MobiliPresenter2D
**Refs:** main@7ed8afca55270793ba2e1efc1e29226c86624706; development@b838ce1cf60ba06542b8487876bd1f30430bf50d.
**Escopo:** um contrato de falha de asset no Viewer, sem revisão ampla de geometria ou CSS compartilhado.

## Comportamento comparado

- Em main, app/core/scene-component.js blob 6fa00bb31d2ecd3eeccb1d0e5eabcf410acdcab6 lança um erro genérico quando a máscara inline obrigatória não existe. Para uma máscara de acabamento resolvida ausente, a aplicação silenciosamente a ignora.
- Em development, o componente blob 94130bd00d471cc64af196dde78870aac2788263 lança SceneAssetUnavailableError em ambos os casos. O adaptador do Viewer blob dc125014547a660964961c0d6717e96bc8ebe2a4 captura somente esse erro tipado e usa o fallback acessível já existente. O consumidor é app/viewer/viewer.js; a captura é escopada ao adaptador do Viewer.
- Os payloads são iguais: app/data/mask-data.js blob 4de91735896809c994c26c044fc2041c83d95b2b; app/data/scene-data.js blob 6fb6f79bc4d360d0c8d4d1e799fe6a7ae617cefd; tests/test_mask_semantics.py blob b2a317da7097e7d9c70979fc10983c230e3b94a5 em ambos. Não há lacuna de conteúdo de máscara nem mudança na semântica de assets nesta fatia.
- A asserção de máscara resolvida ausente está no teste de desenvolvimento app/viewer/scene-adapters.test.mjs blob bc847149a919aa8e62b9b51035aa49333eaa0f30; o arquivo da main (c281a8e…) não tem a asserção de erro tipado.

## Gatilho e disposição

public-routing-before-clerk.yml é o gate relevante: seu filtro de PR inclui app/viewer/** e app/core/scene-component.js, e o job estático executa node --test app/viewer/scene-adapters.test.mjs. Em PR para development, o job de contrato roda; o navegador hospedado é reservado a PRs não draft contra main.

Três outros workflows também chamam esse teste, mas suas listas de paths são históricas e não acionam para mudanças nesses dois arquivos. O inventário exato de 67 workflows confirmou essas condições. stone-browser.yml não chama o teste. Não acrescentei uma chamada duplicada.

**Disposição:** classificar a diferença como robustez evoluída em development, com caminho de teste relevante já alcançável. Não copiar para main nem alterar dados/assets; main permanece estável. GIT-003 e TST-004 permanecem parciais pelas famílias e pelo mapa de gates ainda não concluídos.

## Limites

Revisão somente de fonte, workflow e asserts existentes; nenhum teste executado localmente. Sem alteração de código runtime, produção, armazenamento ou main.
