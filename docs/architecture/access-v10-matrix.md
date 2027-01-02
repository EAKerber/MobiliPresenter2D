# Acesso no plano 1.0

Mapa de referência para ACE-01 e ACE-05. A autorização efetiva pertence ao servidor. Os links do menu ajudam a orientar a navegação e não concedem acesso.

## Páginas e jornadas

| Entrada | Jornada | Autoridade |
| --- | --- | --- |
| `/`, `/about/`, `/how-it-works/`, `/viewer/` | Visitante consulta conteúdo público e campanhas divulgadas | Projeção pública e decisão explícita de divulgação |
| `/config/` | Admin e staff configuram; acesso temporário válido permite a jornada legada; contexto comercial usa seleção de campanha | `configuration` e `buyer-configuration` verificam sessão e escopo; `campaign-configurator` exige admin ou atribuição comercial válida |
| `/admin.html` | Admin consulta e edita a administração, campanhas e recursos comerciais | `administration.manage` para bootstrap e recursos; catálogo de campanhas aplica a política de gestão |
| `/access/manage.html` | Admin e staff gerenciam concessões temporárias | `access.grants.manage` no servidor; emissão, consulta e revogação passam por `access-grants` |
| `/commercial/` | Admin ou vendedor autorizado consulta negociações e documentos; vendedor com staff mantém sua jornada interna | Capacidades comerciais e atribuição por campanha e proprietário são verificadas por recurso |
| `/access/` | Pessoa com convite válido resgata uma concessão temporária | `access-redeem` valida token e origem; a sessão tem escopo e expiração |

## Matriz de ações

| Recurso e ação | Capacidade ou condição | Escopo e recusa |
| --- | --- | --- |
| Bootstrap administrativo e recursos comerciais, leitura e escrita | `administration.manage` | Admin; escrita valida origem e revisão conforme o handler |
| Catálogo de campanhas, consulta e publicação | `administration.manage`; `campaign.manage` consta da política de capacidades | O handler atual exige administração; publicação valida revisão e confirmação de divulgação |
| Concessões, consulta, emissão e revogação | `access.grants.manage` | Admin ou staff; servidor valida sessão, origem e concessão |
| Configuração interna | `internal.pages` e `configurator.use` conforme a rota | Admin ou staff; concessão temporária tem escopo próprio e expiração |
| Negociação, leitura e alteração | `commercial.negotiation.read` ou `commercial.negotiation.write` | Admin ou vendedor proprietário com atribuição ativa da campanha; negar ausência, expiração ou escopo divergente |
| Confirmação de venda | `commercial.sale.confirm` | Mesma verificação de recurso e atribuição; o cliente não fornece a autoridade |
| Recursos comerciais administrativos | `administration.manage` | Admin; o handler valida leitura e escrita de recursos |
| Atribuições comerciais e campos financeiros privados | `commercial.financial.manage` | Admin; atribuições são limitadas às campanhas publicadas. `commercial.documents.manage` está declarada na política, sem handler próprio que a exija |
| Divulgação de campanha | Política de campanha e confirmação explícita de divulgação | A projeção pública exclui dados privados e retira a divulgação ao fim da vigência |
| Encerramento de sessão | Sessão e verificação de origem no endpoint aplicável | Revoga o acesso temporário antes de concluir a saída |

## Gestão futura por e-mail

Uma identidade verificada deve ser resolvida no servidor antes de associá-la a grupos. Um vínculo futuro pode registrar identidade, grupo, página, seção, ação, escopo, início, término e revogação. A interface deverá refletir a autorização resolvida e cada operação deverá verificá-la novamente. O modelo atual usa papéis de identidade, concessões temporárias e atribuições comerciais por campanha. Ainda não existe administração genérica de grupos por e-mail. Não conceder acesso a partir de um endereço informado pelo navegador.

## Fontes e verificação

As capacidades e condições comerciais estão em `netlify/access/identity-policy.mjs`. A navegação está em `app/core/private-navigation.js`. As rotas são definidas nos handlers de `netlify/functions/` e em `netlify.toml`. Os testes de política em `app/tools/test-access-policy.mjs`, de serviço em `tests/commercial-service.test.mjs` e de fronteiras em `tests/ci/access-surface-boundaries.test.mjs` cobrem verificações locais. A matriz descreve a implementação atual e deve ser revista quando essas fronteiras mudarem. A execução local não comprova uma sessão hospedada.
