# Métricas de navegação do Portfólio e do Articles

## Intenção

Registrar navegação no Portfólio e no Articles em um endpoint do Articles, mostrar os eventos recentes na administração e manter somente uma contagem cumulativa de visualizações por artigo. Os eventos detalhados poderão servir de base para um mapa de calor futuro. A limpeza será manual, com o padrão de retenção sugerido por `ANALYTICS_RETENTION_DAYS` (30 dias).

## Objetivos

- Contar visualizações do portfólio, da listagem do blog e de cada artigo.
- Registrar downloads do PDF do currículo e do PDF de artigo.
- Registrar cliques e profundidade de rolagem com coordenadas normalizadas, para permitir uma visualização de mapa de calor posteriormente.
- Enviar todos os eventos ao endpoint público de ingestão no Articles, sem expor credenciais no Portfólio.
- Exibir eventos retidos em uma nova aba administrativa e oferecer expurgo manual dos eventos anteriores ao número de dias informado.
- Exibir no relatório administrativo uma coluna de visualizações por artigo.
- Reter para sempre, em uma tabela agregada independente, somente o total acumulado de visualizações de cada artigo.
- Aplicar migração SQL versionada pelo Drizzle.

## Fora de escopo

- Implementar a visualização gráfica do mapa de calor nesta entrega.
- Criar um job automático de expurgo.
- Armazenar IP bruto, dados de formulário, texto clicado, conteúdo digitado, URL completa com query/hash, endereço de e-mail ou associação com conta autenticada.
- Gravar geolocalização sem ação explícita do visitante.
- Tentar deduplicar visitas por pessoa: cada carregamento efetivo de uma página de artigo incrementa a contagem do artigo.

## Dados e privacidade

O endpoint aceita apenas eventos de um conjunto fechado de tipos e campos, valida tamanho e formato, remove query string e fragmento dos caminhos e não persiste cabeçalhos IP ou user-agent. O evento de clique contém somente coordenadas relativas à página e uma classe estrutural segura (por exemplo, tipo do elemento); não contém texto, `href`, valores de formulário ou seletor contendo conteúdo. Eventos de rolagem registram progresso em faixas percentuais, com limitação de frequência no cliente.

Cada navegação usa um identificador aleatório de sessão de analytics, separado do identificador de autenticação/comentários já existente. Ele é temporário e não inclui nome, e-mail ou ID de usuário. O Portfólio mantém esse identificador na sessão da aba e o transmite ao iframe do Articles por `postMessage` validado pela origem que já é permitida para integração; isso permite relacionar o percurso entre os dois apps sem cookie de terceiros. O Articles cria uma sessão separada para acesso direto fora do Portfólio.

O compartilhamento de localização não é solicitado ao abrir uma página. Uma ação explícita e opcional pede a permissão do navegador. Se autorizada, o cliente arredonda latitude e longitude para uma casa decimal antes de enviar; o servidor não recebe a coordenada precisa. A localização fica associada apenas aos eventos sujeitos ao expurgo manual.

O endpoint não usa IP para identificar visitantes. O provedor de hospedagem pode manter logs operacionais fora do banco da aplicação, sob controles próprios; esses logs não são importados para a tabela de eventos.

## Armazenamento e retenção

- `analytics_events`: eventos detalhados com `created_at`, tipo, aplicação de origem, caminho normalizado, locale opcional, sessão aleatória opcional, referência do artigo opcional, coordenadas normalizadas ou faixa de rolagem e localização arredondada opcional. Índices por data, sessão, aplicação/caminho e artigo/data suportam consulta e expurgo.
- `article_visit_counts`: uma linha por artigo, com somente `article_id` e contador cumulativo. A linha permanece mesmo após o expurgo dos eventos detalhados. A contagem soma visualizações de todas as localizações do artigo.
- `ANALYTICS_RETENTION_DAYS`: inteiro positivo; padrão de interface e operação `30` se ausente ou inválido. O painel inicia o campo com esse valor, mas permite selecionar outro número de dias. Uma limpeza de N dias remove eventos com `created_at` anterior a `agora - N dias`; nunca apaga contagens agregadas.
- Uma migration no diretório Drizzle cria as tabelas e índices. A instrução de aplicação deve ser documentada para o banco Neon usado pelo Articles.

## Endpoint e fluxo

O endpoint de ingestão no Articles é público e sem sessão de usuário, pois os clientes são páginas públicas. Ele aceita apenas os domínios de produção do Portfólio e do Articles e origens locais documentadas para desenvolvimento. A lista de origens é configuração de servidor; CORS e validação do cabeçalho `Origin` reduzem chamadas não esperadas, mas não são tratados como mecanismo de autenticação. Payload inválido, origem não permitida ou excesso de tamanho é rejeitado. Falhas de analytics nunca bloqueiam navegação, renderização ou download.

Articles registra page views após mudanças de rota na listagem e em artigos. Portfólio registra suas rotas próprias e o início de download do PDF do currículo; quando o iframe estiver exibindo o blog, a view é contada pelo Articles para não duplicar o evento. O download de PDF de um artigo gera evento no Articles. Nenhum conteúdo do PDF é enviado ao endpoint.

Para suportar chamadas do GitHub Pages ao Articles, o endpoint implementa preflight CORS e respostas apropriadas para os métodos de ingestão. As origens de produção cobrem `https://tiagocosmai.github.io` e `https://tiagocosmai-articles.vercel.app`; desenvolvimento cobre os servidores locais do Portfólio e Articles sem permitir curingas em produção.

## Administração

- A aba principal de relatório recebe uma coluna de visualizações acumuladas por artigo.
- Uma nova aba **Eventos** apresenta os eventos ainda retidos, com data/hora, tipo, site, caminho, locale, sessão e artigo, sem mostrar atributos técnicos ocultos.
- A mesma tela oferece controle numérico de dias e ação explícita de expurgo, mostrando quantos eventos foram removidos e a data de corte. A API administrativa exige sessão de admin; membro comum não pode consultar nem apagar eventos.
- O painel mostra a janela de retenção sugerida pela variável de ambiente, mas o valor submetido pelo administrador prevalece para aquela limpeza.
- A tabela agregada de visitas não é editável nem apagada pelo expurgo.

## Abordagens consideradas

1. **Somente page views e downloads:** menor volume e implementação mais curta, mas não preserva os sinais necessários para um futuro mapa de calor.
2. **Eventos limitados com clique/rolagem e proteção de dados — escolhida:** cobre as métricas solicitadas e prepara heatmaps sem gravar IP, textos, formulários ou localização sem ação explícita. Mantém os eventos brutos por prazo curto e as contagens de artigos separadas.
3. **Gravação de sessão completa ou serviço analítico externo:** adiciona custo, mais dados pessoais e dependência operacional; não é necessária para a visão futura descrita.

## Decisões de implementação deixadas ao executor

- Nome e rota final do endpoint, mantendo contrato com origem e validação descritos acima.
- Limites anti-abuso compatíveis com o runtime Vercel e o banco atual, sem persistir IP bruto.
- Paginação e ordenação da aba de eventos, com volume recente e previsível.
- Granularidade da limitação de frequência de cliques/rolagens, sem perder a utilidade para um heatmap.
- Compatibilidade com páginas antigas e comportamento silencioso quando analytics estiver indisponível.

## Critérios de aceitação

- Page views de Portfólio, listagem de blog e artigos aparecem no painel junto de downloads de PDF.
- Percursos entre Portfólio e blog dentro do iframe podem ser agrupados pela sessão temporária; acesso direto ao Articles também é registrado.
- Cliques e rolagens geram coordenadas/progresso normalizados suficientes para futura agregação visual, sem persistir texto ou conteúdo de formulários.
- A localização só é solicitada após ação explícita e somente a versão arredondada pode ser persistida.
- Um carregamento de artigo incrementa o contador permanente daquele artigo e a coluna do relatório reflete esse total.
- Expurgar com 1 ou 2 dias remove apenas eventos anteriores ao corte selecionado; a variável dá o padrão de 30 dias e não há cron.
- Eventos e expurgo são acessíveis somente a administradores; a coleta pública aceita apenas payloads válidos das origens permitidas.
- Migração documentada pode ser aplicada no Neon antes do deploy do código.
