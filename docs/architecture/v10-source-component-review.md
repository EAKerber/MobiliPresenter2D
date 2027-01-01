# Fontes e componentes da execução v1.0

## Proveniência

A cópia local de Plano-Diretor-MobiliPresenter2D-v1.0-draft.md tem SHA-256 8f56cc46f56d78d0cc98a140714352f05a8d6884e43d122ec5a1711ac4870480. Após normalizar finais de linha, seu texto é prefixo integral do documento canônico do Design System, blob fcbbd24572279ecf558cd86c25a385dec3005514. O canônico acrescenta o registro de integração. A identidade dos bytes da Library não foi confirmada.

A cópia local mobili-layout-comercial-v3-isolado.zip tem SHA-256 7d96d6829124b045c04320714665a70779e739e56dbc5dfae47cb5137a698ef8. O guia descreve dados, acesso e assinatura simulados. A seleção por gesto e teclado substitui estrelas por opção. O protótipo não é autoridade de permissão ou persistência.

A cópia local campaign-schema-draft-v2-20261219.zip tem SHA-256 52e0dc8aa45270d78fcebfaa89591cf3abc3c0fd06b8087f5868062735acbcdC. O guia e o mapa de impacto mostram que substituir o objeto publicado V5 pelo envelope quebra os leitores existentes. O recorte mantém o contrato técnico e cria resolução comercial separada. O SQL do pacote é uma proposta sem implantação comprovada.

O protótipo v4, a prova comercial, a correção de menu, o mapa de componentes, o plano de interfaces, o schema v3 e os inventários da Library ainda precisam de verificação direta dos arquivos originais. A matriz de 26 áreas do plano canônico registra suas decisões de integração. A origem dos arquivos locais não comprova identidade com a Library.

## Revisão das 26 áreas no recorte atual

| Área | Consumidor e origem | Estado ou limite |
|---|---|---|
| 01 Cabeçalho privado | app/admin.html e app/commercial/index.html, private-header | Reuso da marca e navegação |
| 02 Menu privado | app/core/private-navigation.js | Entrada comercial condicionada a permissão; teste de navegador |
| 03 Abas de grupos | app/admin/admin-tabs-keyboard.js | Grupos existentes com teclado |
| 04 Opções de grupo | app/admin/admin-navigation.mjs | Destinos preservados |
| 05 Favoritos | app/admin/admin-navigation.mjs | Gesto e teclado, sem estrelas |
| 06 Título de tela | app/admin.html, app/commercial/index.html | Hierarquia semântica; revisar composição visual hospedada |
| 07 Cartões | app/admin/admin.css | Reuso dos cartões existentes |
| 08 Campos | app/admin/campaign-admin.mjs | Edição por contrato e revisão |
| 09 Ações | app/admin/admin.css e app/commercial/commercial.css | Ações escopadas ao fluxo |
| 10 Barra de ferramentas | app/admin/admin-navigation.mjs | Navegação por tarefa; validar variantes visuais |
| 11 Mensagens | app/commercial/commercial.mjs | Estado, erro e resultado incerto anunciados |
| 12 Visão comercial | app/commercial/index.html | Lista autorizada; painel de métricas ainda não homologado |
| 13 Listas | app/commercial/commercial.mjs | Lista filtrada sem tabela duplicada |
| 14 Negociação | app/commercial/commercial.mjs | Rascunho, revisão e emissão |
| 15 Resumo | app/commercial/commercial.mjs | Fatos e totais recebidos do servidor |
| 16 Contrato e impressão | app/commercial/commercial.css | Folha escopada; assinatura fora do recorte |
| 17 Custos e comissões | app/admin/commercial-resources-admin.mjs | Privacidade no servidor; política a homologar |
| 18 Modelos | app/admin/commercial-resources-admin.mjs | Revisões e condições; validação jurídica pendente |
| 19 Histórico | netlify/access/commercial-service.mjs | Eventos por revisão; retenção hospedada pendente |
| 20 Campanhas e vínculos | app/admin/campaign-admin.mjs | Editor por revisão; inscrição automática pendente |
| 21 Preços | app/core/campaign-contract.js | Vínculo e vigência; sem precedência global |
| 22 Editores técnicos | docs/architecture/admin-v10-navigation.md | Cinco editores preservados |
| 23 Página principal | app/landing/campaign-browser.js | Busca contextual |
| 24 Viewer | app/viewer/viewer.js | Projeção contextual e caminho legado preservado |
| 25 Configurador | app/config/campaign-workspace.js | Seleção contextual e transferência validada |
| 26 Tema, foco e textos | app/core/ui-copy.js e app/admin/admin.css | Reuso do tema e cópia; revisão hospedada pendente |
