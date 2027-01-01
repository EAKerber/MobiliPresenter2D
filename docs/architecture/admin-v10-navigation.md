# Admin 1.0 — destinos dos editores existentes

A navegação agrupa os cinco editores existentes sem alterar os contratos V5.
As permissões e a publicação continuam verificadas na fronteira existente.

| Entrada anterior | Destino | Ações preservadas |
|---|---|---|
| Etapas | Gestão → Etapas | Criar, editar, remover e ordenar etapas; editar grupos, seções, itens, vínculos, estados iniciais e dimensões |
| Dependências e eventos | Gestão → Dependências e eventos | Criar, editar e remover dependências e eventos de dimensões ou estados |
| Preços | Comercial → Preços | Editar preços tipados e ajustes, opções comerciais existentes e divulgação de preço base |
| Dados dos objetos | Catálogo técnico → Dados dos objetos | Selecionar objeto, editar conteúdo e associar imagens e máscaras |
| Cores e acabamentos | Catálogo técnico → Cores e acabamentos | Criar, editar e remover materiais, gerenciar disponibilidade de pedras, puxadores e acabamentos |
| Campanhas | Gestão → Campanhas | Editar catálogo, hierarquia, vínculos e divulgação; validar, publicar e reconciliar revisões |
| Recursos comerciais | Comercial → Recursos comerciais | Versionar clientes, vendedores, políticas e modelos; gerir atribuições por campanha |
| Acesso privado | Acessos | Abrir a gestão de acessos existente, com autorização própria |
| Ações comuns | Cabeçalho e rodapé existentes | Tema, menu privado, sessão, persistência de puxadores, publicação e feedback |

Os favoritos armazenam somente IDs de seção no navegador. O botão da seção atual
oferece alternativa de teclado ao toque prolongado. A navegação preserva o
rascunho durante a troca de abas; sair da página com alterações solicita confirmação
do navegador. A página de acessos mantém seu próprio controle de autorização. A gestão de recursos comerciais não cria contas no provedor de identidade.

Validar com o build, os testes de hierarquia e publicação V5 em navegador local
e tests/admin-navigation-browser.cjs em larguras desktop e móvel. A integração hospedada e os contratos de campanhas e comercial têm critérios próprios.
