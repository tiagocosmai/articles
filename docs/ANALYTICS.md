# Métricas de navegação

## Variáveis

Configure no projeto Articles da Vercel:

- `ANALYTICS_RETENTION_DAYS`: sugestão inicial para o expurgo manual; padrão `30` quando ausente ou inválida.
- `ANALYTICS_ALLOWED_ORIGINS`: origens separadas por vírgula que podem enviar eventos. Em produção, inclua `https://tiagocosmai.github.io` e `https://tiagocosmai-articles.vercel.app`. Para desenvolvimento, inclua apenas os hosts/portas locais necessários.
- `DATABASE_URL`: conexão do Neon, necessária para a migration e para a aplicação.

Não use prefixos `VITE_` ou `NEXT_PUBLIC_` nessas configurações do servidor e nunca versione valores reais. O token não é necessário para analytics.

## Aplicar a migration no Neon

Faça backup conforme seu procedimento usual antes de alterar o banco de produção. A migration `drizzle/0005_visitor_analytics.sql` cria as tabelas de eventos e contagens. Aplique-a uma única vez antes de publicar a versão da API que usa essas tabelas:

```sh
npm run db:migrate
```

O Drizzle Kit lê `DATABASE_URL` do ambiente do processo. Antes do comando, disponibilize a URL do Neon no ambiente local de forma segura ou use um ambiente operacional protegido que já tenha essa variável configurada. Não cole a URL em um comando compartilhado nem em logs. A migration não roda automaticamente no build da Vercel.

Os contadores começam em zero quando a coleta é publicada; visitas anteriores não podem ser recuperadas. Cada visualização pública de artigo incrementa o contador permanente. A limpeza manual apaga somente eventos detalhados anteriores ao corte selecionado, nunca os contadores.

## Ordem de deploy

1. Configure `ANALYTICS_RETENTION_DAYS` e `ANALYTICS_ALLOWED_ORIGINS` na Vercel.
2. Aplique a migration no Neon.
3. Publique o Articles para ativar o endpoint e a administração.
4. Publique o Portfólio no GitHub Pages; no build local, `VITE_ANALYTICS_API_ORIGIN` pode apontar para o Articles local ou de produção. Se ausente, o client usa a origem de produção documentada acima.

Depois do deploy, abra `/admin/eventos` para confirmar os eventos recebidos, use o relatório para conferir a coluna **Visitas** e execute o expurgo manual com o prazo desejado. O expurgo remove apenas eventos detalhados; os totais por artigo permanecem.

## O que os eventos representam

Views são carregamentos de página, sem deduplicação por visitante. Eventos de download significam que o fluxo de geração/abertura da impressão foi iniciado com sucesso; o navegador não informa se a pessoa confirmou salvar o arquivo. Cliques guardam somente posição normalizada e tipo estrutural permitido. Rolagem guarda faixas de progresso. Localização aproximada só é solicitada após ação explícita e é arredondada no cliente antes do envio.

Analytics é best-effort: se o endpoint estiver indisponível, a navegação e os downloads continuam funcionando. O painel de eventos e o botão de expurgo são restritos a administradores. Não há rotina automática de expurgo.
