# MD-003 — Aceitação da baseline quantitativa

## Escopo e autoridade

O registro operacional mantém os 125 IDs como denominador canônico do plano. Cada trilha usa seus IDs aplicáveis, exclui apenas not_applicable e concede crédito confirmado apenas a done. O limite superior inclui estados ainda incertos, sem presumir falha ou crédito parcial. Implementação local, desenvolvimento, main, validação e aprovação/publicação permanecem separadas da reconciliação.

A baseline fixada em md-003-status-baseline-2026-12-31-readback.json reproduz a projeção por ID. A calibração ARC em md-003-status-baseline-2026-12-30-arc.json identifica 58 pares declarados após normalização, com pesos relativos explícitos. A calibração não ARC e pública em md-003-bounded-weighted-readback-2027-01-01.json identifica 21 pares delimitados e projeta as seis trilhas a partir do registro fixado. Um contrato sem ID no registro permanece desconhecido. ARC-16 continua dependente da definição do pacote.

## Regra de interpretação

Os pesos de esforço e criticidade são estimativas relativas de planejamento nos respectivos pares. Implementações compartilhadas podem aparecer em mais de um contrato e consumidor. Os recortes não são somados como esforço, e não sustentam uma porcentagem global ponderada ou previsão de calendário. Consumidores ainda não mapeados permanecem desconhecidos. A duração de CI não mede esforço humano. As séries históricas permanecem nos arquivos originais.

## Aceitação

As auditorias Python e Node existentes verificam independentemente as mesmas fontes fixadas, a unicidade dos pares, os pesos, os denominadores aplicáveis e os limites das trilhas. Os testes também reproduzem o registro de 125 IDs e preservam os pins históricos. A condição metodológica de MD-003 é a reprodução da baseline pelas duas auditorias. A cobertura individual dos produtos continua sujeita aos respectivos contratos e gates.

Atualizar os números quando houver mudança efetiva de cobertura. A reconciliação deste método não homologa consumidores sem evidência e não cria obrigação de reconstruir tempos passados.
