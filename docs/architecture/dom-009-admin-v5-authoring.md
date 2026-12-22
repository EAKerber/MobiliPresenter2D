# DOM-009 — Autoria do documento V5 no Admin

O editor mantém um rascunho do modelo V5. A validação completa e a autorização de publicação continuam nos contratos e no endpoint. A interface apresenta estados de edição, navegação e feedback.

| Área | Dados editados | Limite de autoria |
| --- | --- | --- |
| Objetos e assets | conteúdo do objeto, dimensões e referências de assets | A interface mantém seleção e foco; o contrato valida dimensões e referências. |
| Etapas, grupos e seções | rótulos, disponibilidade, composição e ordem | Reordenação preserva o rascunho; regras estruturais e validação completa permanecem no domínio. |
| Materiais e associações | materiais, grupos e vínculos aos alvos | Seleção visual não concede disponibilidade nem altera a seleção inicial por equivalência visual. |
| Acabamentos, puxadores e pedra | elegibilidade, vínculos e preferências iniciais independentes | O V5 reconcilia escolhas válidas e preserva os campos não editados. |
| Dependências e eventos | relações, gatilhos, ações e valores | A interface edita regras tipadas; execução e validação pertencem ao domínio. |
| Preços | tipos, ajustes e permissão explícita do preço-base público | Cálculo e projeção pública permanecem nos contratos de preço; a permissão é um campo separado. |
| Shell | aba ativa, foco, mensagens, estado ocupado e sessão | Estado de apresentação não faz parte do documento publicado. |

O gate existente tests/admin-v5-save-browser.cjs exercita edição por família, troca de abas, validação sem escrita, Save explícito, documento completo e recarga com armazenamento sintético. Também cobre conflito, acesso e respostas atrasadas. A recuperação de rejeições sem objeto de erro exibe a mensagem de nova tentativa e permite recuperar o editor.

A evidência cobre o contrato e o navegador local. Identity, Blob e concorrência do provedor hospedado mantêm validação própria. O mapa de famílias de controles acessíveis permanece em CMP-017.
