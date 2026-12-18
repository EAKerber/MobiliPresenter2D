# Campanhas e coleções independentes

Estado de descoberta, pós Plano Diretor v0.9. Nenhuma migração foi autorizada nesta etapa.

## Estrutura atual

- `app/data/catalog-data.js` mantém um catálogo de módulos e acessórios. `app/core/configuration.js` deriva dele o registro de itens e a cena.
- A hierarquia em `app/core/administration-v5.js` organiza a apresentação em etapas, grupos e seções. Ela não define campanhas ou coleções comerciais independentes.
- `app/core/pricing-contract.js` descreve valores e ajustes, sem regras de vigência de campanha ou preço pós-campanha.

## Necessidade futura

Modelar uma coleção versionada de módulos e sua associação a uma campanha. Cada campanha terá nome, endereço, início e término original e efetivo. Registrar extensão ou redução e manter o histórico da alteração. Prever associação futura de clientes sem exigir sua implementação inicial.

Cada módulo poderá ter preço pós-campanha e um controle de ativação. Por padrão, a vigência acompanha o término efetivo da campanha, com data de substituição explícita quando configurada. Definir fuso horário, limites de vigência, precedência e validação no servidor antes da implementação.

## Antes de implementar

Confirmar isolamento de identidade, cenas, preços e versões das coleções; revisar publicação e compatibilidade com configurações existentes. Planejar testes de fronteira de data, extensão, redução, substituição e desativação. Esta descoberta não altera o runtime.
