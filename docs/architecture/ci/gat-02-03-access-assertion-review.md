# GAT-02/03 — revisão limitada das asserções de acesso

Base examinada: development `acd8fae988366621154d84d9ced6e51776165bf9`.
Escopo: `development-access-dto-boundary.yml`, testes offline de acesso. A comparação considera o efeito observado, o recurso protegido e as dependências substituídas. Não mede cobertura integral dos workflows.

Blobs Git da base examinada

- `tests/ci/access-dto-boundary.test.mjs` — `0da9d056e21ef775f7586c578229271477408c0e`
- `tests/ci/access-surface-boundaries.test.mjs` — `164e784e6274294f61b33dd542c0671f6a8427db`
- `.github/workflows/development-access-dto-boundary.yml` — `f9bcd6a4e639f6a3c48e1258bbbb1627c7175a7b`

| Asserção e fonte | Contexto e risco | Decisão |
|---|---|---|
| `access-dto-boundary.test.mjs`, “buyer API denies before Blob and only trusts verified sessions”: anônimo 401, Buyer sem autorização 403, contadores de abertura e leitura zerados | Handler Buyer, Identity e sessão sintéticas, dados privados do cliente. A sessão temporária verificada permite a projeção; falha de armazenamento produz 503. | Manter. A negativa antes do Blob se parece com a do Admin, mas protege outro recurso e aceita outro tipo de sessão. |
| `access-surface-boundaries.test.mjs`, “administrative configuration and bootstrap require admin before protected reads”: anônimo 401, Buyer 403, Staff 403 no endpoint de configuração, contadores zerados | Configuração administrativa e bootstrap. Admin pode ler; falha de Identity retorna 503 sem nova abertura. | Manter. A mesma classe de negativa não comprova a política administrativa no handler Buyer. |
| `access-surface-boundaries.test.mjs`, “temporary-session handlers enforce origin, expiry, logout revocation and internal secret”: origem externa 403 sem resgate, token expirado 400 sem cookie, logout inválido sem Set-Cookie | Resgate, sessão, logout e verificação interna. Exercita efeitos e credenciais diferentes dos endpoints de leitura. | Manter. Os testes de leitura não verificam emissão/limpeza de cookie nem origem do resgate. |
| Ambos os arquivos contêm verificações de filtros do workflow para push e PR | O primeiro exige caminhos dos contratos V5 e comandos específicos. O segundo exige endpoint Buyer, projeção e mapeamento de rota. | Há estrutura repetida de inspeção YAML, mas conjuntos de entradas distintos. Uma função auxiliar poderia reduzir código; remover uma verificação perderia cobertura. |

Execução reproduzível:

```sh
node --test tests/ci/access-dto-boundary.test.mjs tests/ci/access-surface-boundaries.test.mjs
```

Os testes usam dependências sintéticas. Não comprovam Identity, Blob ou sessões hospedadas. Esta amostra não autoriza retirar gates nem reutilizar resultados entre SHAs. GAT-02/03 permanecem parciais até revisão dos demais contratos e contextos.
