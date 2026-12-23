# Clube do Jogo

Contrato de implementação v1 para os projetos `zetho` e `zetho-api`. A comunidade joga um título durante o mês e escolhe o próximo em uma votação. Quem quiser sugerir ou votar pode fazê-lo mesmo sem participar do desafio. O servidor determina o período e o resultado.

## Mapa do site

| Entrada no Zetho | Destino | Conteúdo |
| --- | --- | --- |
| Menu principal, em Clube do Jogo | `/clube-do-jogo` | Aba Jogo do mês, jogo atual, participação, atalho para a votação e quadro de participantes |
| Aba Votação ou atalho do desafio | `/clube-do-jogo/votacao` | Data de abertura, fila durante a votação ou resultado até a virada |
| Capa e título | `/jogo/:slug` | Página existente do jogo |
| Participante | `/player/:gamertag` | Perfil público existente |
| Ação que exige conta | `/entrar?clube=mes` ou `/entrar?clube=votacao` | Login com retorno à aba correspondente, sem executar a ação automaticamente |
| Como funciona, sair do desafio e sugerir jogo | Diálogos na página atual | Regras, confirmação de saída e busca com confirmação da sugestão |

As duas abas têm URLs próprias, com navegação pelo Angular Router, recarga direta, histórico e link canônico próprio. As páginas admitem visitantes. Registrar ambas em [app.routes.ts](../src/app/app.routes.ts) e [app.routes.server.ts](../src/app/app.routes.server.ts), com renderização pública no servidor e sem cache de conteúdo personalizado. Usar o [SeoService](../src/app/core/system/seo/seo.service.ts) e incluir apenas as duas páginas novas no `GET /sitemap.xml` de `zetho-api`, em `src/system/sitemap/sitemap.service.ts`, com a origem configurada na instância. Diálogos e fases da votação não geram URLs no sitemap.

## Ciclo mensal

O servidor usa o calendário de `America/Sao_Paulo`. Os limites iniciais são inclusivos e os finais exclusivos. `cycle` é o mês do desafio em curso e de todas as escritas. `poll.targetCycle` é o mês seguinte, inclusive na passagem de dezembro para janeiro.

| Período local | `poll.status` | Ações |
| --- | --- | --- |
| Do início do dia 1 ao início do dia 15 | `upcoming` | Consultar quando a votação abre |
| Do início do dia 15 até o fim do dia 28 | `open` | Sugerir, votar, trocar ou retirar o voto |
| Após o dia 28, se ainda houver dias no mês | `closed` | Consultar o resultado e a classificação final |

- Com jogo definido, o desafio aceita entrada e saída durante todo o mês. Sair preserva sugestões e voto. Participar não altera a biblioteca.
- Qualquer perfil habilitado pode sugerir jogos do catálogo local, exceto o jogo atual. Cada jogo ocupa uma posição por votação. A sugestão começa com zero votos. Se já estiver na fila, mostrar o item existente e preservar autoria e horário.
- Cada perfil tem um voto por votação. Selecionar outro jogo substitui o voto. Selecionar o mesmo jogo na interface solicita a retirada explicitamente.
- Ordenar por votos decrescentes, instante da sugestão crescente e, se ainda houver empate, `game.$id` crescente. A regra vale inclusive quando todas as sugestões têm zero votos.
- Com a votação encerrada, a API fixa o vencedor. O jogo só muda no início do mês seguinte. Nesse instante, o quadro, a fila e os votos passam a consultar a nova chave de ciclo. Os registros anteriores permanecem preservados.
- Sem sugestões, o resultado é vazio. Sem vencedor anterior e sem jogo inaugural configurado, o mês começa com `game: null`. A interface mantém a votação e omite a entrada em um desafio sem jogo.

## Fronteiras e responsabilidades

| Camada | Responsabilidade |
| --- | --- |
| Angular, `src/app/core/game-club` | Componentes standalone, as duas abas, estado local em signals, tipos, diálogos e serviço HTTP |
| Angular, infraestrutura compartilhada | [SocialApi](../src/app/shared/infra/social-api.ts) para consulta e escritas, sessão via `AuthStore` e busca no [catálogo](../src/app/core/games/games.service.ts) |
| NestJS, `src/modules/game-club` | `GameClubModule` registrado no `AppModule`, controller com guards e validação dos parâmetros, serviço de aplicação para leitura e escrita, regras de calendário e classificação e resolução idempotente do mês |
| NestJS, infraestrutura | `AppwriteModule` para TablesDB e `TransactionService`, `UserBlocksModule` para visibilidade e agendador já configurado no projeto |
| Catálogo e perfis | Dados de `games`, mídias do jogo e `user_profiles`. Projetar apenas campos públicos, sem duplicar o catálogo nas tabelas do clube |

A leitura do clube entrega as duas abas juntas para manter mês e votação coerentes. O navegador nunca escreve diretamente no Appwrite. A API consulta apenas os ciclos necessários e lê as coleções em lotes limitados, incluindo páginas além do limite padrão do Appwrite. Resolver jogos e perfis em lote, evitando uma consulta por participante. A resposta v1 contém o quadro visível e a fila completos. A soma de votos e a contagem de participantes são derivadas dessas listas. Monitorar volume da resposta e duração da apuração antes de ampliar a escala.

## Contrato HTTP

Caminhos relativos a `environment.zethoApiEndpoint`. Usar os caminhos sem barra inicial ao chamar `SocialApi`. Escritas exigem JWT Appwrite no header `Authorization: Bearer <jwt>`. O servidor obtém o perfil pela sessão. O cliente nunca transmite o autor, o próprio perfil, a hora, a pontuação ou o vencedor.

| Método e caminho | Corpo | Sucesso |
| --- | --- | --- |
| `GET /game-club` | — | `200` com `GameClub` |
| `PUT /game-club/:cycle/membership` | — | `204` inscrito |
| `DELETE /game-club/:cycle/membership` | — | `204` fora do quadro |
| `PUT /game-club/:cycle/suggestions/:gameId` | — | `204` jogo presente na fila |
| `PUT /game-club/:cycle/vote` | `{"gameId":"jogo_42"}` | `204` voto definido ou trocado |
| `DELETE /game-club/:cycle/vote` | — | `204` sem voto |

A busca usa o endpoint público existente `GET /games/search?q=...&page=1&pageSize=12`. O resultado fornece o `$id` local de cada jogo. Os IDs aceitos têm até 36 caracteres, começam com letra ou dígito e seguem o padrão `^[a-zA-Z0-9][a-zA-Z0-9._-]{0,35}$`. A fila e o voto usam esse mesmo identificador. Após um `204` sem corpo, recarregar o clube. Repetir o mesmo PUT ou DELETE mantém o estado desejado, inclusive após perda da resposta. Repetir um PUT de voto jamais o remove.

### Resposta da consulta

```ts
interface GameClub {
  cycle: string
  startsAt: string
  endsAt: string
  game: ClubGame | null
  members: ClubMember[]
  joined: boolean
  poll: {
    targetCycle: string
    opensAt: string
    closesAt: string
    status: 'upcoming' | 'open' | 'closed'
    suggestions: ClubSuggestion[]
    myVoteGameId: string | null
    winner: ClubGame | null
  }
}

interface ClubGame {
  $id: string
  name: string
  slug: string
  coverUrl: string | null
  heroUrl: string | null
  releaseYear: string | null
  developer: string | null
  genre: string | null
}

interface ClubMember {
  profileId: string
  gamertag: string
  avatarUrl: string | null
  joinedAt: string
}

interface ClubSuggestion {
  game: ClubGame
  suggestedBy: string | null
  suggestedAt: string
  votes: number
}
```

- Meses usam `YYYY-MM` e instantes usam ISO 8601 em UTC. Para dezembro de 2026, `cycle` é `2026-12`, `targetCycle` é `2027-01`, `opensAt` é `2026-12-15T03:00:00.000Z` e `closesAt` é `2026-12-29T03:00:00.000Z`. O último minuto exibido é 23h59 de 28 de dezembro. Fevereiro comum encerra a votação no mesmo instante em que troca de mês. Nesse caso o resultado já aparece como jogo do mês seguinte.
- `suggestedBy` contém a gamertag sem arroba, ou `null` quando o perfil não pode ser mostrado. `votes` é inteiro não negativo. Não há lista de votantes no DTO.
- `poll.winner` só é preenchido após apuração com vencedor. Antes da abertura, `suggestions` é uma lista vazia. O jogo atual e o vencedor podem ser nulos independentemente.
- `OptionalAppwriteSessionGuard` permite consulta pública com `joined: false` e `myVoteGameId: null`. Uma sessão válida recebe apenas os próprios estados individuais. Aplicar `Cache-Control: private, no-store` na resposta. O SSR consulta como visitante.
- Ocultar do quadro perfis bloqueados nos dois sentidos com `UserBlocksService`. Anonimizar a autoria de sugestões desses perfis sem alterar o total de votos, a classificação ou o resultado coletivo.
- Aplicar `AppwriteSessionGuard` nas escritas e validar o perfil e os identificadores no servidor. `:cycle` deve ser um mês válido e corresponder ao mês em curso. Uma aba desatualizada não pode aderir ao próximo desafio automaticamente.

### Erros e recuperação

| HTTP | Interpretação | Ação da interface |
| --- | --- | --- |
| `400` | Mês, identificador ou corpo inválido | Informar que a operação não pôde ser validada |
| `401` e `403` | Sessão ausente, expirada ou perfil sem permissão | Oferecer autenticação quando cabível, sem repetir a escrita automaticamente |
| `404` | Jogo ou sugestão inexistente, ou API antiga sem a rota | Atualizar dados em caso de item ausente. Na indisponibilidade da consulta, mostrar falha e opção de tentar novamente |
| `409` | Ciclo desatualizado, janela fechada, jogo atual como sugestão, desafio sem jogo ou disputa de escrita | Reconsultar o estado vigente e não reenviar para outro ciclo |
| Falha de rede ou `5xx` | Resultado incerto ou indisponível | Manter estado confirmado, liberar tentativa e reconciliar pela consulta |

O cliente decide pelo status HTTP e usa mensagens próprias em português. Detalhes de erro do banco e identificadores técnicos ficam fora da tela.

## Persistência e concorrência

Em `zetho-api/appwrite.config.json`, banco `app`, quatro tabelas privadas com `$permissions: []` e `rowSecurity: false`. Somente a API acessa essas tabelas com o adaptador existente.

| Tabela | Identidade lógica | Dados |
| --- | --- | --- |
| `game_club_cycles` | `$id = YYYY-MM` | `gameId` opcional, `revision` com um novo UUID por alteração de votação, `closedAt` e `winnerGameId` opcionais |
| `game_club_members` | `cycle + profileId` | O instante de entrada vem de `$createdAt` |
| `game_club_suggestions` | `cycle + gameId` | `profileId` do primeiro autor e `$createdAt` da sugestão |
| `game_club_votes` | `cycle + profileId` | `gameId` da sugestão escolhida |

Usar IDs determinísticos nas três tabelas de itens. Cada uma recebe um índice por ciclo e um índice único composto pelas duas colunas da identidade lógica. A unicidade por identidade lógica impede inscrições duplicadas, sugestões repetidas e dois votos simultâneos do mesmo perfil. Contar os votos a partir das linhas vigentes evita divergência de contadores em trocas e retiradas.

1. Ao resolver o mês, concluir a votação anterior se houver uma rodada pendente. Criar no máximo uma linha para o mês corrente com o vencedor anterior como `gameId`. Se duas instâncias tentarem criar a linha, a segunda relê a linha efetivamente criada.
2. Para sugerir ou votar, validar a janela do calendário e o ciclo aberto. A transação grava a alteração e renova a revisão da mesma linha de ciclo usada no fechamento. Ao disputar uma revisão, reler e revalidar tempo e estado antes de nova tentativa limitada.
3. No fechamento, apurar a classificação consistente com a revisão lida e persistir `winnerGameId`, `closedAt` e nova revisão na transação. Uma alteração concorrente exige nova leitura. `closedAt` preenchido torna a apuração definitiva, inclusive sem vencedor.
4. Rodar a resolução às 00h locais dos dias 1 e 29 e sob demanda. As duas entradas usam a mesma regra. O caminho sob demanda cobre reinício, perda do agendamento ou `SCHEDULER_DISABLED=true`. Não há endpoint para forçar a passagem do tempo.

## Critérios de implementação e validação

**Front-end.** Seguir o [guia de interface](../.github/UI_GUIDELINES.md), o [shell](../src/app/app.html) e o [quadro dos fundadores](../src/app/core/founders/founders.html). Priorizar seções de largura total, cantos retos, divisórias, botões existentes, tokens de cor, ícones Phosphor e avatares circulares. Preservar estados de carregamento, vazio, erro, mídia ausente, visitante, participante e voto escolhido. Proteger foco e teclado nos diálogos, validar temas e tamanhos de tela. O layout aprovado serve de referência para hierarquia e fluxos.

**Estado.** Invalidar consultas antigas na troca de sessão, rota, ciclo, busca ou gravação, incluindo ida e volta à mesma conta. Evitar ações duplicadas em andamento e verificar a sessão antes e depois de obter o JWT. Uma tela aberta durante a virada deve reconsultar o ciclo. A autorização final cabe sempre à API.

**Back-end.** Testar os limites de dia e mês com relógio controlado, fevereiro comum e bissexto, dezembro para janeiro, ausência de jogo inaugural, perfis ocultos, inativos ou sem sessão, duplicatas, troca e retirada de voto, desempate, fila vazia, conflito entre voto e fechamento, reexecução da apuração e registro único do módulo. Conferir a geração das duas URLs no sitemap.

**Aceite conjunto.** Em ambiente isolado, uma pessoa entra no desafio e vê seu nome. Outra adiciona um jogo sem entrar. Ambas podem votar. Repetir a sugestão preserva a posição, autoria e total. No fim da janela, novas escritas da votação são recusadas, mas a inscrição no desafio permanece possível até a virada. Na próxima consulta do novo mês, a capa muda para o vencedor, o quadro está vazio e uma ação com o mês anterior é rejeitada.

## Ordem de implantação

1. No repositório `zetho-api`, conferir o plano local com `pnpm appwrite:provision-game-club`. Em instâncias existentes, confirmar o projeto de destino e provisionar com `pnpm appwrite:provision-game-club --apply`. Instalações novas que já importaram o schema atualizado dispensam esse passo. Verificar colunas, índices e permissões. Uma resposta de saúde da API por si só não valida o schema.
2. Se houver jogo inaugural, definir no servidor `GAME_CLUB_INITIAL_CYCLE` e `GAME_CLUB_INITIAL_GAME_ID` antes da primeira consulta ou execução do agendador no mês de estreia. Informar o mês e o ID local de um jogo existente. A configuração só vale naquele mês e na ausência de vencedor anterior. Trocar o ambiente não reescreve um ciclo criado.
3. Publicar a API, validar a consulta pública e autenticada e depois disponibilizar a navegação do front-end. As mudanças são aditivas e permitem manter o cliente anterior.
4. Em uma reversão, retirar primeiro a interface ou voltar ao cliente anterior. Preservar as tabelas e os resultados. Ao retornar, a resolução sob demanda retoma o calendário.

O escopo desta versão termina no desafio vigente e na votação seguinte. Não inclui administração de datas, simulação, histórico público, prêmios, notificações ou alterações de biblioteca.
