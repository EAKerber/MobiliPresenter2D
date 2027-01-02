# GAT-08 — replay local da seleção consultiva

## Reprodução

Na raiz do Produto, executar `node tools/ci/gat08-local-replay.mjs .`. O JSON registrado em `gat08-local-replay-20270102.json` contém arquivos selecionados, omitidos, tempo de parede, status e hashes SHA-256 do seletor e do mapa. O script não dispara workflows nem publica.

## Medição

Amostra local no recorte de desenvolvimento anterior à PR #1734. A linha de base usa a união de arquivos de comandos literais node --test dos bundles access-surface, buyer-configuration-boundary e shared-scene. O recorte executa os mesmos arquivos quando selecionados, com deduplicação.

| Entrada | Arquivos executados | Tempo local |
| --- | ---: | ---: |
| Base completa do recorte | 13 | 1326 ms |
| Política de identidade | 11 | 1007 ms |
| Endpoint comprador | 7 | 858 ms |
| Dados da cena | 0 | Não medido |
| Caminho desconhecido | 13 | 1407 ms |
| Infraestrutura de seleção | 13 | 1321 ms |

Os casos executados terminaram com status zero. Os dois últimos ativaram fallback integral do recorte. A seleção de cena alcança outros bundles fora do recorte, inclusive navegadores. Zero arquivos aqui não prova cobertura de cena nem ausência de gates. A lista de arquivos omitidos está no JSON.

## Limites

A execução é uma amostra única, em ordem fixa, com custo de inicialização e cache. Os tempos não estimam economia faturada nem causalidade. O recorte não executa comandos de navegador, build ou scripts diretos, e cobertura por arquivo não comprova equivalência de asserções. O seletor permanece consultivo e os workflows existentes continuam obrigatórios.

A execução histórica 53209392546 registra sucesso dos jobs inventory e plan, mas a consulta de jobs disponível não incluiu timestamps. O relatório histórico docs/architecture/ci/tst-001-gate-friction-review-2026-11-24.md registra observações isoladas de 68, 48, 55, 34 e 147 s para cinco workflows de navegador da PR #381. Essas observações não são uma comparação pareada do seletor.

Para estimar economia real, repetir em SHAs equivalentes com timestamps por job, conferir asserções e resultados de cada contrato, incluir navegador e build e consultar o faturamento. Manter fallback conservador e todos os gates atuais enquanto a equivalência não estiver demonstrada.
