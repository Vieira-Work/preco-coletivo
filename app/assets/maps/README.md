# Municípios de São Paulo

Malha simplificada oficial do IBGE (645 municípios), baixada em 26/10/2026.
O campo `nome` foi associado pelo identificador oficial `codarea`.

- Geometria: https://servicodados.ibge.gov.br/api/v3/malhas/estados/35?formato=application/vnd.geo+json&qualidade=minima&intrarregiao=municipio
- Nomes: https://servicodados.ibge.gov.br/api/v1/localidades/estados/35/municipios
- Documentação: https://servicodados.ibge.gov.br/api/docs/malhas?versao=3

A cor representa a quantidade de observações retornadas pela busca, e não o
nível de preços. Localização por município; não representa o endereço da loja.

## Rio de Janeiro

Malha oficial simplificada do IBGE (92 municípios), baixada em 31/10/2026.
Nomes associados pelo `codarea`, com verificação de cobertura completa.

- Geometria: https://servicodados.ibge.gov.br/api/v3/malhas/estados/33?formato=application/vnd.geo+json&qualidade=minima&intrarregiao=municipio
- Nomes: https://servicodados.ibge.gov.br/api/v1/localidades/estados/33/municipios

A exploração seleciona SP ou RJ e filtra os registros pela UF antes de contar
observações e filtrar municípios.
