# Lotes da execução 1.0

## Lote inicial

Base observada em `development` `9e046a7644a1dacdee844f402ef6d03167496b1d` e em `main` `3f79d4ffa7a85231f865fdaf3c0dc3678d82af7f`. A PR #1700 reúne os contratos de campanha e comerciais, contexto da cena local, navegação do Admin e consumidores públicos. A integração em development depende da revisão do SHA final e dos checks aplicáveis.

Os primeiros checks identificaram divergências de catálogo de textos, de proveniência e de seleção de um gate hospedado de fixture restrita. As correções foram agrupadas. O SHA `73431a7407921589db85bb135a85c5629eaadab1` produziu o deploy de prévia `6b37c8f39e8340a0d96d1ceb`, com `deploy_time` de 15 segundos. O valor é duração do deploy, não uma medição individual de minutos faturados. O painel da equipe tem atualização horária.

Nesse SHA, o navegador público exibiu o seletor de campanha sem registros publicados. A navegação local em Chromium passou com zoom de 100%, 200% e 400% e fonte padrão ampliada. O Admin passou no navegador local. A revisão dos checks ainda apontou divergências na proveniência do inventário; a correção é necessária antes da integração. A sessão autenticada e a persistência hospedada seguem pendentes.

## Método

Agrupar correções relacionadas antes de novo push. Reusar testes locais e preservar o gate hospedado restrito aos alvos autorizados. Verificar consumo, margem e builds concorrentes antes do próximo lote. Registrar SHA, duração, resultado e limitações após cada publicação. Não gerar evidências volumosas sem consumidor.

Na consulta seguinte em 01/01/2027, o painel ainda mostrava 0/300 minutos e zero builds concorrentes. A atualização é horária. O próximo lote reúne a reconciliação ARC-13, a revalidação comercial na emissão, a projeção local de orçamento e uma fixture sintética restrita à prévia #1700. A fixture usa apenas stores do deploy e não cria identidades. O gate lê a prévia imutável e confere projeções públicas, preços distintos e ausência de campos privados.

A projeção local aceita uma observação JSON pelo comando `python tools/m2d_ops/build_budget.py <arquivo.json>`. O operador informa ciclo, horário da medição, consumo da equipe, minutos ainda não contabilizados e durações dos builds em andamento e planejados. A ferramenta pede revisão para dados antigos, virada de ciclo ou excesso com reserva. Ela não substitui o painel oficial.

## Revisão da prévia

O SHA `15f2d31e1afd8d013410724ca8e37a16f8e5a5b1` gerou o deploy `6b37cdc00f12fbee5a31de3e`, pronto em 21 segundos. O gate de fixture confirmou duas campanhas e preços distintos na origem imutável, sem campos privados. A medição é do deploy, não do faturamento. O painel da equipe ainda mostrava 0/300 e zero concorrentes às 16h UTC, com atraso horário.

A auditoria ARC-13 encontrou testes que usavam linhas antigas após mudanças nos controles. O lote seguinte revalida os vínculos de origem, mantém ocorrências sem prova pendentes e cobre a recuperação de rascunho comercial no Chromium local com respostas sintéticas. O gate de comparação de evidência continua consultivo e não dispensa checks. A prévia anterior não comprova o novo SHA.

## Decisões de produto do lote seguinte

O responsável aprovou endereço por empreendimento e inclusão manual explícita de cada unidade. A base inicial da comissão é o valor líquido da venda após desconto. Contratos são documentos imprimíveis com texto aprovado manualmente; assinatura fica para uma etapa futura. A publicação de um novo texto aprovado exige confirmação específica de revisão. O histórico existente permanece preservado.

O lote inclui também recuperação de rascunhos de campanha após conflitos e prova local dos contextos de cena. A validação hospedada continua vinculada ao SHA exato da prévia e não substitui o teste local.

O acesso temporário legado tem escopo genérico de configurador e não autoriza uma campanha específica. A rota contextual exige identidade interna ou vendedor com atribuição válida à campanha. A rota legada mantém seu contrato. Catálogos antigos sem endereço vinculado continuam legíveis para correção explícita, com novas publicações e resolução estritas.

## Integração do lote anterior e recorte seguinte

A PR #1700 foi integrada em development no squash `53bbc45d62d9a8aaa6c5341cb35c23a5af896e2e`. A árvore corresponde ao head testado `0ff132c1247a95278f0c0a634c2a9b6893f52f21`. Os 31 fluxos passaram. A prévia sintética comprovou duas campanhas e projeções públicas; Identity autenticado e concorrência hospedada permanecem sem comprovação. A branch temporária foi retirada após conferência. A PR documental #161 do Design System foi integrada em main no squash `f9adf0dc398522d82a7977006ed85de88a88233f`.

O recorte local seguinte acrescenta reconciliação explícita de revisões comerciais, diretório de clientes limitado por campanha e identificação de torre, planta e conjunto no seletor. Os testes locais cobrem isolamento e navegação. A nova integração ainda depende dos checks no SHA exato. O diretório hospedado com identidade real e a concorrência continuam pendentes.

## Recorte de ciclo comercial e regras efetivas

A PR #1701 foi integrada em development no squash `951e2b2882491364ce3ad2122d67dabadc766a19`, com árvore idêntica ao head `fb623507065370e375b4839604110754a4be912d`. Os 24 workflows passaram e o status do preview #1701 foi success. A branch integrada foi retirada após verificação de equivalência e ausência de PR aberta.

O teste local seguinte exercita duas campanhas, custos e comissões distintos, revisão de recursos, reemissão e venda com contrato anterior preservado. Não comprova persistência hospedada. A consulta de regras efetivas em 01/01 está registrada em `inventories/v10-effective-rules-2027-01-01.json`.

## Reconciliação por critérios verificáveis

A #1702 foi integrada em development no squash `a352a3f495166bbb5625dded8845629b5ab84a5d`, com árvore idêntica ao head `587025ecfb33d224cea693e3266232a25bed5f60`. Nove workflows passaram; não foi solicitada nova prévia Netlify.

A revisão seguinte distingue contratos determinísticos verificados em development de homologação hospedada e promoção para main. Os IDs de modelagem têm provas específicas de código e testes no registro. Acesso real, persistência hospedada e publicação continuam em seus IDs próprios.

## Histórico comercial e documento imprimível

A #1704 foi integrada em development no squash `5bb0019880160f5f491ccb21bc245cc17be90171`, com árvore idêntica ao head `c4c51c9ffb5478646ba1c7eb805b12d1ad15ae3a`. Os 13 workflows passaram. O painel Netlify consultado em 01/01 mostrou 1/300 minuto e zero builds concorrentes, com atualização horária.

O lote seguinte exibe os eventos autorizados da negociação e identifica no documento impresso a revisão da negociação, do modelo e o contexto da campanha. Não inclui assinatura eletrônica nem identifica o autor na projeção do vendedor. Comissão líquida e aprovação manual do texto já são exigidas pelos contratos existentes.

## Busca de empreendimentos e revisão operacional

A #1705 foi integrada em development no squash `f841cf9fbb5373dfd7494b2d51d6da3d71bdb66d`, com a árvore do head `b50dd511b80960471e2923abf7a39a35fb4dc926`. Os nove workflows passaram, sem nova prévia.

A busca pública encontra empreendimentos e endereços sem depender de acentos ou espaços repetidos, preservando o filtro de divulgação. A revisão consultiva de promoção compara base, candidato, evidências, efeitos e orçamento fornecidos. A concordância de checks distingue proteção desconhecida de ausência confirmada. As verificações ao vivo e a autorização continuam necessárias.

## Capacidades por cena, acessos antigos e referências comerciais

SCN-08 mantém a matriz local por cena e capacidade, com responsável, teste e próximo passo para cada lacuna. A matriz não habilita publicação da lavanderia. ADM-08 permite carregar concessões antigas por cursor estável sem expor novos dados ou alterar permissões. A validação PostgreSQL real permanece pendente. COM-10 permite localizar negociações autorizadas por contrato ou venda, inclusive contratos anteriores.

Verificação local com testes de matriz, paginação, autorização e comercial, além dos testes de navegador de acesso e comercial. As provas hospedadas de persistência e concorrência continuam separadas. Nenhum deploy foi solicitado para este recorte.
