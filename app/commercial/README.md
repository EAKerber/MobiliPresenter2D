# Negociações

A página /commercial/ lista negociações autorizadas, abre registros por ID, cria e revisa rascunhos, emite contratos a partir de modelos aprovados, reabre, confirma a venda e imprime o contrato selecionado. O servidor determina valores, permissões, política e versões.

No Configurador, a ação Negociar transfere o contexto e a seleção pela sessão da aba. A transferência remove campos extras e a seleção é validada no servidor. A página também aceita um arquivo JSON de seleção no formato do contrato de transferência.

A sessão Identity e os recursos comerciais publicados são necessários. IDs de cliente, vendedor e modelo são informados explicitamente. O vendedor é derivado da sessão no servidor; o campo de vendedor é destinado a administradores. Falhas de rede após gravação deixam o resultado incerto e exigem consulta antes de nova tentativa.

O build do Produto gera o bundle com esbuild. Para testar o cliente localmente, executar `node --test tests/commercial-ui.test.mjs`. A validação autenticada hospedada depende de Identity e dos recursos comerciais publicados.
