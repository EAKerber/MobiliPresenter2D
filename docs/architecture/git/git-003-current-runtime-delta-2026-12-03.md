# GIT-003 — leitura atual do delta de runtime

**Captura:** 2026-12-03  
**Repositório:** `EAKerber/MobiliPresenter2D`  
**Refs exatas:** `main@03245cd333ec74a261bdc234dc3af2113514a559`; `development@a252c7c42ae5906e7cf66ab59a0ef0f06b3c3ac1`.  
**Escopo:** comparar árvores completas e classificar os caminhos de aplicação ainda relevantes. Este recibo não recomenda igualar as árvores nem substitui a classificação de todos os 125 IDs.

## Resultado estrutural

As duas árvores recursivas foram lidas sem truncamento: 953 caminhos em `main` e 1.738 em `development`.

| Relação entre árvores | Quantidade |
|---|---:|
| Só em `main` | 6 |
| Só em `development` | 791 |
| Mesmo caminho, blobs diferentes | 135 |
| Mesmo caminho, blob idêntico | 818 |

Os seis caminhos exclusivos de `main` são dois workflows de higiene, três manifests de disposições/retirada ligados a refs exatas e um snapshot ARC-13 histórico. **Nenhum caminho de aplicação existe somente em `main`.** Os dois caminhos de aplicação exclusivos de `development` são `app/admin/admin-tabs-keyboard.js` e `app/core/scene-component.css`.

Entre caminhos compartilhados com conteúdo diferente, 36 pertencem a `app/`. A árvore de aplicação de `development` não mudou entre a captura GIT-003 em `c46443b9fd1bb2128d1a9b55b70288a3ddfae71d` e o head atual; os recibos de aplicação daquela captura continuam apontando para os mesmos blobs. Isso não valida automaticamente cada diferença visual.

## Disposição dos recortes revisados

| Caminhos | Disposição |
|---|---|
| `app/core/published-configuration.js` e `app/tools/test-published-configuration.js` | A versão atual de `development` passa `scene` ao normalizador na leitura V3 publicada. A correspondente versão de `main` não passa esse contexto. O teste atual de desenvolvimento cobre registros V3 sem o mapa `objectAssets` e registros parciais, recuperando somente defaults cuja autoridade pertence à cena e preservando valores explícitos. O head de aplicação atual mantém os blobs já validados pela PR #779 e seu gate exato. É uma evolução presente em `development`; não há código de `main` para portar para esse destino. Isso não prova comportamento de Identity/Blob hospedados. |
| `app/viewer/INTEGRATION.md` | A seção adicional em `development` registra a topologia compartilhada do renderer e é documental/datada. Preservar como anotação daquele estado; não copiar para `main` como se fosse uma mudança de runtime ou decisão estética. |
| `app/viewer/viewer.css`, `app/core/scene-component.css`, `app/viewer/index.html` e `app/config/index.html` | `main` mantém regras estruturais da cena no CSS do Viewer. `development` carrega uma folha compartilhada antes das folhas próprias do Viewer e do Configurador, mantendo no CSS do Viewer a skin e os estados locais. A mudança é uma extração arquitetural para dois consumidores, não uma função ausente em `main` que precise ser importada para `development`. A equivalência visual exata entre os dois destinos não foi medida neste recibo; manter esse ponto como desconhecido e usar os gates visuais próprios antes de qualquer promoção. |
| Restantes caminhos de aplicação | Os mapas GIT-003 existentes cobrem famílias públicas, Admin/V5, Viewer/máscaras e menu/tema; esta captura não converte mera menção a um caminho em prova de equivalência. Os caminhos ainda sem disposição semântica explícita devem permanecer na fila. |

## Conclusão

A comparação atual não encontrou implementação de runtime exclusiva de `main` a ser integrada em `development`. As diferenças de aplicação revisadas são evolução própria da branch de desenvolvimento ou extração compartilhada; nenhuma justifica merge de árvore ou reversão para copiar a estrutura de `main`. O contrato visual Viewer/Configurador continua sem prova comparativa neste recibo.

GIT-003 permanece parcial: ainda falta classificar as demais diferenças de conteúdo, testes, workflows, documentação e evidências por intenção, consumidor, precedência e gate. A contagem de commits exclusivos não é tratada como contagem de funcionalidades.

**Validação:** leitura das duas árvores recursivas exatas; readback dos arquivos de aplicação citados; confirmação de que os blobs `app/**` não mudaram desde a captura `c46443b`. Nenhum código de produto foi modificado e nenhum teste foi executado nesta revisão.
